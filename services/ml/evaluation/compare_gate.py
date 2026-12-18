"""Development ablation of topic support. Only this offline process overrides the gate."""

import json
from unittest.mock import patch

from fastapi.testclient import TestClient

from dinowiki_ml.corpus import INDEX, index_status, load_sources
from dinowiki_ml.embeddings import load_dense
from dinowiki_ml.main import create_app
from evaluation.metrics import abstention_metrics, target_matches
from evaluation.run_development import development_queries, post


def measure():
    state, manifest = index_status(load_sources())
    if state != "ready":
        raise RuntimeError("Build the current corpus first.")
    queries, label_hash = development_queries(manifest["corpus_version"])
    records = {r["id"]: r for r in manifest["records"]}
    result = {"dev_sha256": label_hash, "corpus_version": manifest["corpus_version"], "encoders": {}}
    for name in ("minilm", "bge"):
        client = TestClient(create_app(dense_loader=lambda m, n=name: load_dense(m, n)))
        if not client.get("/health").json()["semantic_ready"]:
            raise RuntimeError(f"Build {name} first.")
        rows = []
        # Keep the same hybrid ranking, subject filters, top-two context and quote verification.
        with patch("dinowiki_ml.answers.topic_support", return_value=True):
            for q in queries:
                if q["expected_state"] == "taxon_lookup":
                    continue
                reply = post(client, "/ask", {"query": q["query"]})
                cited = [records[s["evidence_id"]] for s in reply["segments"]]
                rows.append({"id": q["id"], "expected_state": q["expected_state"],
                             "abstained": reply["insufficient_evidence"],
                             "target_cited": any(target_matches(t, r) for t in q["targets"] for r in cited)})
        result["encoders"][name] = abstention_metrics(rows)
    return result


if __name__ == "__main__":
    data = json.dumps(measure(), indent=2, allow_nan=False) + "\n"
    (INDEX.parent / "development-without-topic-gate.json").write_text(data)
    print(data)
