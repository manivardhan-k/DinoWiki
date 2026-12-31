"""Measure the time to encode the Tier 1 documents with each provisioned text model."""

import argparse
import hashlib
import json
import os
import platform
import subprocess
import sys
from datetime import datetime, timezone
from importlib.metadata import version
from pathlib import Path
from time import perf_counter_ns

from .run_performance import SERVICE, command_output, elapsed_ms, peak_rss_mib, summary


def measure(name):
    import numpy as np
    from dinowiki_ml import embeddings as emb
    from dinowiki_ml.corpus import index_status, load_sources

    state, manifest = index_status(load_sources())
    if state != "ready":
        raise ValueError(f"Tier 1 index is {state}")
    rows = manifest["records"]
    texts = [row["search_text"] for row in rows]
    unique = list(dict.fromkeys(texts))
    signature = emb.MODELS[name].signature()
    index = emb.snapshot_path(manifest, name)
    snapshot = emb.read_snapshot(index, signature)
    if snapshot is None or snapshot[0] != {"encoder": signature, "corpus_version": manifest["corpus_version"],
                                           "records": emb.record_keys(manifest)}:
        raise ValueError(f"Rebuild the {name} reference index for this corpus.")

    start = perf_counter_ns()
    encoder = emb.get_encoder(name)
    load_ms = elapsed_ms(start)
    start = perf_counter_ns()
    batches = [encoder.encode(unique[i:i + emb.BATCH_SIZE]) for i in range(0, len(unique), emb.BATCH_SIZE)]
    encode_ms = elapsed_ms(start)
    ordered = dict(zip(unique, np.concatenate(batches), strict=True))
    matrix = np.stack([ordered[t] for t in texts])
    difference = float(np.max(np.abs(matrix - snapshot[1])))
    if not np.allclose(matrix, snapshot[1], rtol=1e-5, atol=1e-6):
        raise ValueError(f"{name} embeddings differ from the reference index by up to {difference}")
    return {"corpus_version": manifest["corpus_version"], "signature": signature, "records": len(rows),
            "unique_texts": len(unique), "batch_size": emb.BATCH_SIZE, "shape": list(matrix.shape),
            "index_bytes": index.stat().st_size, "model_load_ms": load_ms, "encoding_ms": encode_ms,
            "max_absolute_difference": difference, "peak_rss_mib": peak_rss_mib()}


def benchmark(repeats):
    started = datetime.now(timezone.utc).isoformat()
    runs = {"minilm": [], "bge": []}
    order = []
    for cycle in range(repeats):
        for name in (("bge", "minilm") if cycle % 2 else ("minilm", "bge")):
            cmd = [sys.executable, "-m", "evaluation.time_embeddings", "--worker", name]
            runs[name].append(json.loads(subprocess.check_output(cmd, cwd=SERVICE, text=True)))
            order.append(name)
    if len({r["corpus_version"] for group in runs.values() for r in group}) != 1:
        raise ValueError("The atlas sources changed during the comparison.")
    return {"started_utc": started, "finished_utc": datetime.now(timezone.utc).isoformat(),
            "service_commit": command_output("git", "rev-parse", "HEAD"),
            "script_sha256": hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
            "machine": platform.platform(), "cpu": command_output("sysctl", "-n", "machdep.cpu.brand_string"),
            "memory_bytes": command_output("sysctl", "-n", "hw.memsize"), "cores": os.cpu_count(),
            "python": platform.python_version(), "onnxruntime": version("onnxruntime"),
            "order": order, "repeats_per_encoder": repeats, "percentiles": "nearest rank",
            "samples": runs, "encoding_ms": {name: summary([r["encoding_ms"] for r in group])
                                              for name, group in runs.items()}}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--worker", choices=("minilm", "bge"), help=argparse.SUPPRESS)
    parser.add_argument("--repeats", type=int, default=5)
    parser.add_argument("--output", type=Path, default=SERVICE / ".artifacts/tier1-encoding-time.json")
    args = parser.parse_args()
    if args.worker:
        print(json.dumps(measure(args.worker)))
    else:
        if not 1 <= args.repeats <= 20:
            parser.error("choose 1–20 fresh workers per encoder")
        result = benchmark(args.repeats)
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(json.dumps(result, indent=2) + "\n")
        print(json.dumps(result["encoding_ms"]))
