"""Run only the public plan cases and fixed negatives, never the held-out split."""

import json
from pathlib import Path

from fastapi.testclient import TestClient

from dinowiki_ml.embeddings import load_dense
from dinowiki_ml.main import create_app

BASE = Path(__file__).resolve().parent
SEEDS = [
    ("Were tyrannosaur scales preserved everywhere?", "trex-scaled-skin"),
    ("Did horns prove combat?", "triceratops-horn-use"),
    ("Do we know the original color of T. rex?", "trex-color-unknown"),
]


def run():
    fixed = [json.loads(line) for line in (BASE / "queries/fixed-unsupported.jsonl").read_text().splitlines()]
    results = {}
    for name in ("minilm", "bge"):
        client = TestClient(create_app(dense_loader=lambda manifest: load_dense(manifest, name)))
        health = client.get("/health").json()
        if any(row["corpus_version"] != health["corpus_version"] for row in fixed):
            raise ValueError("fixed cases require their frozen corpus")
        if not health["semantic_ready"]:
            raise RuntimeError(f"build and provision {name} before comparing encoders")
        entry = {"corpus_version": health["corpus_version"], "retrieval": {}, "ask": [], "fixed": []}
        for mode in ("keyword", "semantic", "hybrid"):
            ranks = []
            for query, target in SEEDS:
                response = client.post("/search/text", json={"query": query, "mode": mode, "top_k": 10})
                response.raise_for_status()
                retrieved = [r["locator"] for r in response.json()["results"]]
                ranks.append(retrieved.index(target) + 1 if target in retrieved else None)
            entry["retrieval"][mode] = {"ranks_at_10": ranks, "queries": len(ranks),
                                        "hits_at_5": sum(rank is not None and rank <= 5 for rank in ranks)}
        for query, target in SEEDS:
            reply = client.post("/ask", json={"query": query})
            reply.raise_for_status()
            answer = reply.json()
            entry["ask"].append({"target": target, "mode": answer["answer_mode"],
                                 "target_cited": any(r["locator"] == target for r in answer["evidence"])})
        for row in fixed:
            reply = client.post("/ask", json={"query": row["query"]})
            reply.raise_for_status()
            answer = reply.json()
            entry["fixed"].append({"id": row["id"], "abstained": answer["insufficient_evidence"],
                                   "closest_count": len(answer["closest_evidence"])})
        results[name] = entry
    return results


if __name__ == "__main__":
    result = run()
    path = BASE.parent / ".artifacts" / "public-smoke.json"
    path.write_text(json.dumps(result, indent=2) + "\n")
    print(json.dumps(result, indent=2))
