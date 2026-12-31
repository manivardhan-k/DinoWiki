"""Measure how the atlas's supplementary search affects retrieval of known development targets."""

import json
import subprocess

from fastapi.testclient import TestClient

from dinowiki_ml.corpus import INDEX, ROOT, load_sources
from dinowiki_ml.embeddings import MODELS
from dinowiki_ml.main import create_app
from dinowiki_ml.paper_passages import write_json
from dinowiki_ml.retrieval import DEFAULT_RRF_CONSTANT
from dinowiki_ml.supplements import search_manifest
from evaluation.compare_fusion import fusion_setting
from evaluation.metrics import paired_interval, ranking_metrics, summarize
from evaluation.run_development import BASE, current_manifest, development_queries, post


def atlas_cards(queries):
    inputs = [{"id": q["id"], "query": q["query"]} for q in queries]
    result = subprocess.run(["node", "--import", "tsx", str(BASE / "atlas-evidence.ts")], cwd=ROOT,
                            input=json.dumps(inputs), stdout=subprocess.PIPE, text=True, check=True, timeout=180)
    return json.loads(result.stdout)


def measure():
    core = current_manifest()
    discovery = search_manifest(core, load_sources(), ROOT)
    queries, split_hash = development_queries(core["corpus_version"])
    positive = [q for q in queries if q["targets"]]
    cards = atlas_cards(positive)
    records = {r["id"]: r for r in discovery["records"]}
    rows = []
    scopes = {"tier1": core, "atlas": discovery}
    settings = {"tier1": ("tier1", DEFAULT_RRF_CONSTANT), "atlas": ("atlas", DEFAULT_RRF_CONSTANT),
                "atlas_k10": ("atlas", 10), "atlas_k100": ("atlas", 100)}
    with TestClient(create_app()) as client:
        for q in positive:
            methods = {}
            shown = cards[q["id"]]
            for setting, (scope, constant) in settings.items():
                with fusion_setting(constant):
                    reply = post(client, "/search/text", {"query": q["query"], "mode": "hybrid", "top_k": 10,
                                                          "include_supplementary": scope == "atlas"})
                if reply["mode"] != "hybrid" or reply["corpus_version"] != scopes[scope]["corpus_version"]:
                    raise ValueError(f"Unexpected search mode or index for {q['id']} with {setting}.")
                ids = [r["id"] for r in reply["results"]]
                if setting == "atlas" and (len(shown) != 6 or ids[:6] != shown):
                    raise ValueError(f"The live atlas cards and the local discovery ranking differ for {q['id']}.")
                methods[setting] = ranking_metrics(q["targets"], [records[key] for key in ids])
            rows.append({"id": q["id"], "split_group": q["split_group"], "expected_state": q["expected_state"],
                         "methods": methods, "atlas_card_ids": shown,
                         "supplementary_cards": sum(records[key]["record_type"] == "description" for key in shown)})

    retrieval = {}
    for state in ("all_positive", "answerable", "taxon_lookup"):
        cohort = [row for row in rows if state == "all_positive" or row["expected_state"] == state]
        retrieval[state] = {setting: summarize([row["methods"][setting] for row in cohort]) for setting in settings}
    metrics = ("recall_at_5", "rr_at_10")
    return {"split": "dev", "review_status": "ai_draft_pending_human_review", "dev_sha256": split_hash,
            "encoder": "minilm", "model_revision": MODELS["minilm"].revision,
            "corpora": {name: {"version": m["corpus_version"], "records": len(m["records"])} for name, m in scopes.items()},
            "frozen_questions": len(queries), "default_constant": DEFAULT_RRF_CONSTANT, "retrieval": retrieval,
            "paired_atlas_minus_tier1": {metric: paired_interval(rows, "atlas", "tier1", metric) for metric in metrics},
            "paired_vs_atlas_default": {setting: {metric: paired_interval(rows, setting, "atlas", metric) for metric in metrics}
                                        for setting in ("atlas_k10", "atlas_k100")},
            "displayed_cards": sum(len(r["atlas_card_ids"]) for r in rows),
            "supplementary_cards": sum(r["supplementary_cards"] for r in rows),
            "queries_showing_supplementary": sum(r["supplementary_cards"] > 0 for r in rows), "queries": rows}


if __name__ == "__main__":
    path = INDEX.parent / "development-discovery-scope.json"
    write_json(path, measure())
    print(path)
