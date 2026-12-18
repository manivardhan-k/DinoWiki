"""Check whether a frozen PBDB type-specimen field retrieves its own description in the atlas."""

import json

from fastapi.testclient import TestClient

from dinowiki_ml.corpus import INDEX, ROOT, digest, load_sources
from dinowiki_ml.embeddings import MODELS
from dinowiki_ml.main import create_app
from dinowiki_ml.paper_passages import write_json
from dinowiki_ml.retrieval import DEFAULT_RRF_CONSTANT
from dinowiki_ml.supplements import RAW, search_manifest
from evaluation.compare_discovery_scope import atlas_cards
from evaluation.run_development import current_manifest, post


def measure():
    manifest = search_manifest(current_manifest(), load_sources(), ROOT)
    descriptions = {r["locator"]: r for r in manifest["records"] if r["record_type"] == "description"}
    raw = (ROOT / RAW).read_bytes()
    probes, cases = [], []
    for row in json.loads(raw)["records"]:
        field = row.get("type_specimen")
        if not field:
            continue
        source = f"pbdb:{row['accepted_no']}"
        target = descriptions[source]
        cases.append({"source": source, "specimen_field": field, "target_id": target["id"], "taxon": target["taxon_slug"]})
        probes.extend([{"id": source + "/field", "query": field},
                       {"id": source + "/question", "query": f"Which species has the type specimen {field}?"}])

    orders = {"hybrid": atlas_cards(probes), "keyword": {}, "semantic": {}}
    with TestClient(create_app()) as client:
        for mode in ("keyword", "semantic"):
            for probe in probes:
                reply = post(client, "/search/text", {"query": probe["query"], "mode": mode, "top_k": 6,
                                                      "include_supplementary": True})
                if reply["mode"] != mode or reply["corpus_version"] != manifest["corpus_version"]:
                    raise ValueError(f"Unexpected mode or corpus for {probe['id']}")
                orders[mode][probe["id"]] = [hit["id"] for hit in reply["results"]]
    totals = {}
    for variant in ("field", "question"):
        totals[variant] = {}
        for mode, cards in orders.items():
            ranks = []
            for case in cases:
                order = cards[case["source"] + "/" + variant]
                rank = next((i for i, key in enumerate(order, 1) if key == case["target_id"]), None)
                case.setdefault(variant, {})[mode] = {"rank_in_six": rank, "first_id": order[0] if order else None}
                ranks.append(rank)
            totals[variant][mode] = {"queries": len(ranks), "first": ranks.count(1),
                                     "in_first_five": sum(r is not None and r <= 5 for r in ranks),
                                     "in_first_six": sum(r is not None for r in ranks)}

    return {"source": RAW, "source_sha256": digest(raw), "corpus_version": manifest["corpus_version"],
            "encoder": "minilm", "model_revision": MODELS["minilm"].revision, "fusion_constant": DEFAULT_RRF_CONSTANT,
            "target_basis": "the same PBDB record that supplied the field", "descriptions": len(descriptions),
            "with_type_specimen": len(cases), "distinct_fields": len({c["specimen_field"] for c in cases}),
            "question_template": "Which species has the type specimen {field}?", "counts": totals, "cases": cases}


if __name__ == "__main__":
    path = INDEX.parent / "pbdb-specimen-lookup.json"
    write_json(path, measure())
    print(path)
