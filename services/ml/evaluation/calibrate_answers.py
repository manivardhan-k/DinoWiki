"""Compare answer gates on frozen development queries. All retrieved records remain read-only."""

import json

from dinowiki_ml.answers import DEFAULT_GATE, Gate, answer
from dinowiki_ml.corpus import INDEX, index_status, load_sources
from dinowiki_ml.embeddings import load_dense
from dinowiki_ml.retrieval import BM25
from evaluation.metrics import abstention_metrics, target_matches
from evaluation.run_development import development_queries


def measure():
    sources = load_sources()
    status, manifest = index_status(sources)
    if status != "ready":
        raise RuntimeError(f"Rebuild the {status} index before calibration.")
    queries, label_hash = development_queries(sources.version)
    sparse = BM25(manifest["records"])
    records = {r["id"]: r for r in sparse.records}
    data = {"dev_sha256": label_hash, "corpus_version": sources.version,
            "review_status": "ai_draft_pending_human_review", "default": vars(DEFAULT_GATE), "variants": []}
    for model in ("minilm", "bge"):
        dense = load_dense(manifest, model)
        if dense is None:
            raise RuntimeError(f"Provision and build {model}.")
        for prominence in (0.10, 0.15, 0.20):
            for separation in (0.00, 0.03):
                gate = Gate(prominence, separation)
                rows = []
                for query in queries:
                    if query["expected_state"] == "taxon_lookup":
                        continue
                    reply = answer(sparse, dense, query["query"], sources, gate=gate)
                    cited_ids = sorted({s["evidence_id"] for s in reply["segments"]})
                    rows.append({"id": query["id"], "expected_state": query["expected_state"],
                                 "abstained": reply["insufficient_evidence"], "cited_ids": cited_ids,
                                 "target_cited": any(target_matches(t, records[i])
                                                     for i in cited_ids for t in query["targets"])})
                data["variants"].append({"model": model, **vars(gate), "summary": abstention_metrics(rows),
                                         "by_query": rows})
    return data


if __name__ == "__main__":
    data = measure()
    path = INDEX.parent / "answer-calibration.json"
    path.write_text(json.dumps(data, indent=2, allow_nan=False) + "\n")
    for entry in data["variants"]:
        counts = entry["summary"]
        print(entry["model"], entry["prominence"], entry["separation"],
              f"cited {counts['answerable_target_cited']}/{counts['answerable']}, "
              f"answered {counts['answerable_answered']}/{counts['answerable']}, "
              f"unsupported answered {counts['unsupported_answered']}/{counts['unsupported']}")
