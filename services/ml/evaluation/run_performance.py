"""Time Tier 1 public examples with local model files and fresh, serial Python workers."""

import argparse
import hashlib
import json
import math
import os
import platform
import resource
import subprocess
import sys
from datetime import datetime, timezone
from importlib.metadata import version
from pathlib import Path
from time import perf_counter_ns

SERVICE = Path(__file__).resolve().parents[1]
QUERIES = (
    "Were tyrannosaur scales preserved everywhere?",
    "Did horns prove combat?",
    "Do we know the original color of T. rex?",
    "What is known about Velociraptor skin?",
)
SCENARIOS = (
    ("keyword", "minilm"),
    ("semantic", "minilm"), ("hybrid", "minilm"), ("ask", "minilm"),
    ("semantic", "bge"), ("hybrid", "bge"), ("ask", "bge"),
)


def elapsed_ms(start):
    return (perf_counter_ns() - start) / 1_000_000


def peak_rss_mib():
    raw = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    return raw / (1024**2 if sys.platform == "darwin" else 1024)


def summary(values):
    ordered = sorted(values)
    return {
        "n": len(values),
        "p50_ms": ordered[math.ceil(0.50 * len(ordered)) - 1],
        "p95_ms": ordered[math.ceil(0.95 * len(ordered)) - 1],
    }


def time_request(client, operation, query):
    payload = {"query": query, "mode": operation, "top_k": 6}
    start = perf_counter_ns()
    if operation == "health":
        response = client.get("/health")
    elif operation == "ask":
        response = client.post("/ask", json={"query": query})
    else:
        response = client.post("/search/text", json=payload)
    duration = elapsed_ms(start)
    response.raise_for_status()
    body = response.json()
    if operation == "health":
        if not (body["semantic_ready"] and body["keyword_ready"]):
            raise RuntimeError("build and provision both local encoder indexes before benchmarking")
        outcome = body["index_status"]
    elif operation == "ask":
        if body["generation_used"]:
            raise RuntimeError("this benchmark measures extractive Ask")
        outcome = body["answer_mode"]
    else:
        if body["mode"] != operation:
            raise RuntimeError(f"unexpected retrieval fallback: {body['mode']}")
        outcome = body["mode"]
    return {"query_index": QUERIES.index(query), "ms": duration, "outcome": outcome}


def worker(operation, model, warm_cycles):
    start = perf_counter_ns()
    from dinowiki_ml.main import create_app
    import_ms = elapsed_ms(start)
    if operation == "import":
        return {"import_ms": import_ms, "peak_rss_mib": peak_rss_mib()}

    from fastapi.testclient import TestClient

    def load_model(manifest):
        from dinowiki_ml.embeddings import load_dense
        return load_dense(manifest, model)

    with TestClient(create_app(dense_loader=load_model)) as client:
        if warm_cycles:
            for query in QUERIES:
                time_request(client, operation, query)
            samples = [time_request(client, operation, query)
                       for _ in range(warm_cycles) for query in QUERIES]
        else:
            samples = [time_request(client, operation, QUERIES[0])]
        peak = peak_rss_mib()
        if operation == "ask":
            time_request(client, "health", QUERIES[0])
    return {"samples": samples, "peak_rss_mib": peak}


def spawn(operation, model, cycles=0):
    command = [sys.executable, "-m", "evaluation.run_performance", "--worker", operation,
               "--model", model, "--warm-cycles", str(cycles)]
    return json.loads(subprocess.check_output(command, cwd=SERVICE, text=True))


def command_output(*args):
    try:
        return subprocess.check_output(args, cwd=SERVICE, text=True, stderr=subprocess.DEVNULL).strip()
    except (OSError, subprocess.CalledProcessError):
        return None


def source_hashes():
    files = sorted((SERVICE / "dinowiki_ml").glob("*.py"))
    return {path.name: hashlib.sha256(path.read_bytes()).hexdigest() for path in files}


def run(cold_repeats, warm_cycles):
    started = datetime.now(timezone.utc).isoformat()
    initial_load = os.getloadavg()
    hashes = source_hashes()
    artifacts = SERVICE / ".artifacts"
    corpus = json.loads((artifacts / "tier1.json").read_bytes())
    cold, warm = {}, {}
    for operation, model in (("import", "none"), ("health", "minilm"), ("health", "bge"), *SCENARIOS):
        key = f"{operation}/{model}" if operation != "keyword" else "keyword"
        runs = [spawn(operation, model) for _ in range(cold_repeats)]
        timings = [v["import_ms"] if operation == "import" else v["samples"][0]["ms"] for v in runs]
        cold[key] = {**summary(timings), "ms": timings, "peak_rss_mib": [v["peak_rss_mib"] for v in runs]}
    for operation, model in SCENARIOS:
        key = f"{operation}/{model}" if operation != "keyword" else "keyword"
        sample = spawn(operation, model, warm_cycles)
        warm[key] = {**summary([s["ms"] for s in sample["samples"]]), **sample}
    if source_hashes() != hashes:
        raise RuntimeError("The service source changed during this run. Repeat against one version.")
    sizes = [artifacts / "tier1.json", *sorted(artifacts.glob("dense-*.npz")),
             *sorted((SERVICE / ".models").glob("*/*/model.onnx")),
             *sorted((SERVICE / ".models").glob("*/*/tokenizer.json"))]
    return {
        "started_utc": started, "finished_utc": datetime.now(timezone.utc).isoformat(),
        "head": command_output("git", "rev-parse", "HEAD"), "backend_sha256": hashes,
        "hardware": {"os": platform.platform(), "arch": platform.machine(), "cores": os.cpu_count(),
                     "cpu": command_output("sysctl", "-n", "machdep.cpu.brand_string"),
                     "memory_bytes": command_output("sysctl", "-n", "hw.memsize"),
                     "loadavg_start": initial_load, "loadavg_end": os.getloadavg()},
        "dependencies": {package: version(package) for package in
                         ("onnxruntime", "tokenizers", "numpy", "fastapi", "httpx")},
        "python": platform.python_version(), "queries": QUERIES, "top_k": 6,
        "warm_cycles": warm_cycles, "cold_repeats": cold_repeats,
        "percentiles": "nearest rank", "timer": "perf_counter_ns",
        "corpus_version": corpus["corpus_version"], "records": len(corpus["records"]),
        "bytes_on_disk": {str(p.relative_to(SERVICE)): p.stat().st_size for p in sizes},
        "cold": cold, "warm": warm,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cold-repeats", type=int, default=3)
    parser.add_argument("--warm-cycles", type=int, default=8)
    parser.add_argument("--output", type=Path, default=SERVICE / ".artifacts/tier1-performance.json")
    parser.add_argument("--worker", help=argparse.SUPPRESS)
    parser.add_argument("--model", help=argparse.SUPPRESS)
    args = parser.parse_args()
    if args.worker:
        print(json.dumps(worker(args.worker, args.model, args.warm_cycles)))
        return
    if not (1 <= args.cold_repeats <= 20 and 1 <= args.warm_cycles <= 30):
        parser.error("choose 1–20 cold samples and 1–30 warm cycles")
    result = run(args.cold_repeats, args.warm_cycles)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2) + "\n")
    print(args.output)


if __name__ == "__main__":
    main()
