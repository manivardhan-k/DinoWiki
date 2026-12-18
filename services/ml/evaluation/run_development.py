"""Measure the frozen AI-labeled development split. No held-out input is opened."""

import hashlib
import json
import subprocess
from collections import Counter
from pathlib import Path

from fastapi.testclient import TestClient

from dinowiki_ml.corpus import INDEX, index_status, load_sources
from dinowiki_ml.embeddings import MODELS, load_dense
from dinowiki_ml.evidence import verified_segments
from dinowiki_ml.main import create_app
from evaluation.metrics import abstention_metrics, paired_interval, ranking_metrics, sample_composition, summarize, target_matches

BASE = Path(__file__).resolve().parent
METHODS = ("bm25", "minilm_semantic", "minilm_hybrid", "bge_semantic", "bge_hybrid")


def development_queries(version):
    receipt = json.loads((BASE / "split-freeze.json").read_bytes())
    raw = (BASE / "queries/dev.jsonl").read_bytes()
    digest = hashlib.sha256(raw).hexdigest()
    if digest != receipt["split_hashes"]["dev.jsonl"] or version != receipt["corpus_version"]:
        raise ValueError("The development split or its source corpus differs from the freeze.")
    queries = [json.loads(line) for line in raw.splitlines()]
    if any(q["split"] != "dev" or q["corpus_version"] != version for q in queries):
        raise ValueError("Invalid development row.")
    return queries, digest


def post(client, route, body):
    response = client.post(route, json=body)
    response.raise_for_status()
    return response.json()


def current_manifest():
    state, manifest = index_status(load_sources())
    if state != "ready":
        raise RuntimeError(f"Tier 1 index is {state}. Rebuild before measuring.")
    return manifest


def evaluate(manifest, queries, *, answer_cases=None):
    version = manifest["corpus_version"]
    records = {row["id"]: row for row in manifest["records"]}
    clients = {}
    for name in ("minilm", "bge"):
        client = TestClient(create_app(dense_loader=lambda m, model=name: load_dense(m, model)))
        if not client.get("/health").json()["semantic_ready"]:
            raise RuntimeError(f"{name} must be provisioned before comparison.")
        clients[name] = client
    name_cases = [q for q in queries if q["expected_state"] == "taxon_lookup"]
    completed = subprocess.run(["node", str(BASE / "atlas-names.mjs")], check=True, capture_output=True,
                               input=json.dumps([q["query"] for q in name_cases]), text=True)
    name_rankings = dict(zip([q["id"] for q in name_cases], json.loads(completed.stdout), strict=True))
    ranked_rows, answers = [], {name: [] for name in clients}
    for q in queries:
        targets = q["targets"]
        if any(not any(target_matches(t, row) for row in records.values()) for t in targets):
            raise ValueError(f"Unresolvable target in {q['id']}.")
        if targets:
            methods = {}
            for method in METHODS:
                name, mode = ("minilm", "keyword") if method == "bm25" else method.split("_")
                reply = post(clients[name], "/search/text", {"query": q["query"], "mode": mode, "top_k": 10})
                if reply["mode"] != mode or reply["corpus_version"] != version:
                    raise ValueError(f"Unexpected retrieval mode or corpus for {method}.")
                methods[method] = ranking_metrics(targets, [records[row["id"]] for row in reply["results"]])
            if q["id"] in name_rankings:
                methods["atlas_names"] = ranking_metrics(targets, [records["taxon:" + slug] for slug in name_rankings[q["id"]]])
            ranked_rows.append({"id": q["id"], "category": q["category"], "expected_state": q["expected_state"],
                                "split_group": q["split_group"], "methods": methods})
        if q["expected_state"] != "taxon_lookup":
            for name, client in clients.items():
                reply = post(client, "/ask", {"query": q["query"]})
                if reply["corpus_version"] != version:
                    raise ValueError("A source changed while evaluating Ask.")
                cited_ids = list(dict.fromkeys(s["evidence_id"] for s in reply["segments"]))
                valid = verified_segments(reply["segments"], reply["evidence"], extractive=True) if cited_ids else None
                if answer_cases is not None:
                    answer_cases.append({
                        "id": f"{name}/{q['id']}", "model": name, "query_id": q["id"], "query": q["query"],
                        "expected_state": q["expected_state"], "requirements": q["answer_requirements"],
                        "abstained": reply["insufficient_evidence"], "answer_mode": reply["answer_mode"],
                        "segments": reply["segments"], "evidence": reply["evidence"], "closest": reply["closest_evidence"],
                    })
                answers[name].append({"id": q["id"], "expected_state": q["expected_state"],
                                      "abstained": reply["insufficient_evidence"], "cited_ids": cited_ids,
                                      "target_cited": any(target_matches(t, records[i]) for t in targets for i in cited_ids),
                                      "segments": len(reply["segments"]), "quotes_verified": valid})
    results = {}
    for scope in ("all_positive", "answerable", "taxon_lookup"):
        cohort = [row for row in ranked_rows if scope == "all_positive" or row["expected_state"] == scope]
        applicable = (*METHODS, "atlas_names") if scope == "taxon_lookup" else METHODS
        results[scope] = {m: summarize([r["methods"][m] for r in cohort]) for m in applicable}
    differences = {m: {metric: paired_interval(ranked_rows, m, "bm25", metric)
                       for metric in ("recall_at_5", "rr_at_10")} for m in METHODS[1:]}
    for client in clients.values():
        client.close()
    return {"corpus_version": version, "model_revisions": {n: MODELS[n].revision for n in clients},
            "queries_by_category": dict(Counter(q["category"] for q in queries)),
            "sample_composition": sample_composition(queries),
            "retrieval": results, "paired_differences_vs_bm25": differences,
            "ask": {n: abstention_metrics(rows) for n, rows in answers.items()},
            "retrieval_by_query": ranked_rows, "ask_by_query": answers}


def run():
    manifest = current_manifest()
    queries, label_hash = development_queries(manifest["corpus_version"])
    return {"split": "dev", "review_status": "ai_draft_pending_human_review", "dev_sha256": label_hash,
            **evaluate(manifest, queries)}


if __name__ == "__main__":
    result = run()
    path = INDEX.parent / "development.json"
    path.write_text(json.dumps(result, indent=2, allow_nan=False) + "\n")
    print(path)
    print(json.dumps({"retrieval": result["retrieval"], "ask": result["ask"]}, indent=2))
