"""Compare two chunk sizes against source spans on identical admitted paper text."""

import csv
import json
from collections import Counter
from pathlib import Path

import numpy as np

from dinowiki_ml.corpus import ROOT, digest, load_sources, unique_by
from dinowiki_ml.embeddings import BATCH_SIZE, MODELS, DenseIndex, get_encoder, load_dense
from dinowiki_ml.paper_passages import (
    TOKEN_BUDGET, allowed_paragraphs, literature_manifest, spans, tokenizers, write_json,
)
from dinowiki_ml.papers import CACHE, PAPERS, verified_article
from dinowiki_ml.retrieval import BM25, ranked

QUERIES = Path(__file__).parent / "queries"
REPORT = ROOT / "docs/benchmarks/paper-chunk-size.json"


def location(row):
    return row["pmcid"], row["section"], row["paragraph"]


def checked_sources(manifest):
    receipts = unique_by(json.loads((CACHE / "access.json").read_bytes()), "pmcid")
    bibliography = load_sources().references
    paragraphs = {}
    for pmcid in PAPERS:
        root, metadata = verified_article(CACHE, pmcid, receipts[pmcid], bibliography)
        if any(row["record_version"] != metadata["sha256"] for row in manifest["records"] if row["pmcid"] == pmcid):
            raise ValueError(f"The source XML differs from the passage freeze for {pmcid}")
        for section, _, number, value in allowed_paragraphs(root, pmcid):
            paragraphs[pmcid, section, number] = value
    return paragraphs


def checked_probes(manifest, paragraphs):
    raw = (QUERIES / "paper-size-probes.tsv").read_bytes()
    label_file = (QUERIES / "paper-size-labels.json").read_bytes()
    frozen = json.loads(label_file)
    if frozen["corpus_version"] != manifest["corpus_version"] or digest(raw) != frozen["queries_sha256"]:
        raise ValueError("Paper-size probes and passage corpus must match their freeze")
    queries = unique_by(csv.DictReader(raw.decode().splitlines(), delimiter="\t"), "id")
    labels = unique_by(frozen["labels"], "id")
    if labels.keys() != queries.keys():
        raise ValueError("Paper-size queries and labels differ")
    probes = []
    for key, query in queries.items():
        probe = {**query, **labels[key]}
        if "excluded_reason" not in probe:
            paragraph = paragraphs[location(probe)]
            start, end = probe["char_start"], probe["char_end"]
            if not 0 <= start < end <= len(paragraph) or digest(paragraph[start:end].encode()) != probe["sha256"]:
                raise ValueError(f"Source-span verification failed for {key}")
        probes.append(probe)
    return probes, digest(label_file)


def divide(rows, encoders, budget):
    result = []
    for parent in rows:
        text = parent["text"]
        previous = 0
        for start, end in spans(text, encoders, budget):
            if start < previous or text[previous:start].strip():
                raise ValueError(f"Split lost or repeated source content in {parent['id']}")
            lo, hi = parent["char_start"] + start, parent["char_start"] + end
            value = text[start:end]
            result.append({
                "id": f"{parent['id'].rsplit(':', 1)[0]}:{lo}-{hi}",
                "pmcid": parent["pmcid"], "section": parent["section"], "paragraph": parent["paragraph"],
                "char_start": lo, "char_end": hi, "text": value, "search_text": value,
                "content_hash": digest(value.encode()),
            })
            previous = end
        if text[previous:].strip():
            raise ValueError(f"Missing end of {parent['id']}")
    unique_by(result, "id")
    return result


def contains(row, label):
    return (location(row) == location(label)
            and row["char_start"] <= label["char_start"] < label["char_end"] <= row["char_end"])


def measure(index, dense, mode, labels):
    ranks = {}
    for label in labels:
        hits = ranked(index, dense, label["query"], mode)
        ranks[label["id"]] = next((rank for rank, hit in enumerate(hits, 1) if contains(hit.row, label)), None)
    return {
        "top1": sum(rank == 1 for rank in ranks.values()),
        "top5": sum(rank is not None and rank <= 5 for rank in ranks.values()),
        "mrr_at_10": round(sum(1 / rank for rank in ranks.values() if rank is not None and rank <= 10) / len(labels), 4),
        "first_full_span_rank": ranks,
    }


def evaluate():
    manifest = literature_manifest()
    paragraphs = checked_sources(manifest)
    probes, label_hash = checked_probes(manifest, paragraphs)
    labels = [probe for probe in probes if "excluded_reason" not in probe]
    encoders = tokenizers()
    report = {
        "corpus_version": manifest["corpus_version"], "labels_sha256": label_hash,
        "status": "provisional AI source-span engineering probes", "candidates": len(probes),
        "labeled": len(labels),
        "excluded": {p["id"]: p["excluded_reason"] for p in probes if "excluded_reason" in p},
        "variants": {},
    }
    for budget in (TOKEN_BUDGET, 90):
        rows = manifest["records"] if budget == TOKEN_BUDGET else divide(manifest["records"], encoders, budget)
        for row in rows:
            source = paragraphs[location(row)][row["char_start"]:row["char_end"]]
            if row["text"] != source or digest(source.encode()) != row["content_hash"]:
                raise ValueError(f"Unresolved passage locator {row['id']}")
        max_tokens = {
            model: max(len(enc.encode(r["text"], add_special_tokens=False).ids) for r in rows)
            for model, enc in zip(MODELS, encoders, strict=True)
        }
        if max(max_tokens.values()) > budget:
            raise ValueError(f"A passage exceeds the {budget}-token capacity")
        index = BM25(rows)
        methods = {"bm25": measure(index, None, "keyword", labels)}
        for model in MODELS:
            if budget == TOKEN_BUDGET:
                dense = load_dense(manifest, model)
                if dense is None:
                    raise ValueError(f"Build the matching literature {model} index before comparing sizes")
            else:
                encoder = get_encoder(model)
                texts = [r["text"] for r in rows]
                batches = [encoder.encode(texts[i:i+BATCH_SIZE]) for i in range(0, len(texts), BATCH_SIZE)]
                dense = DenseIndex(encoder, np.concatenate(batches))
            for mode in ("semantic", "hybrid"):
                methods[f"{model}_{mode}"] = measure(index, dense, mode, labels)
        report["variants"][str(budget)] = {
            "records": len(rows), "checked_locators": len(rows), "max_tokens": max_tokens,
            "papers": dict(sorted(Counter(r["pmcid"] for r in rows).items())),
            "labels_contained": [p["id"] for p in labels if any(contains(row, p) for row in rows)],
            "methods": methods,
        }
    return report


if __name__ == "__main__":
    result = evaluate()
    write_json(REPORT, result)
    for size, data in result["variants"].items():
        print(size, data["records"], {name: (m["top1"], m["top5"]) for name, m in data["methods"].items()})
