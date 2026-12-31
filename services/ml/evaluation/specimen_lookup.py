"""Exact PBDB type-specimen lookup smoke check on the expanded corpus."""

import json

from fastapi.testclient import TestClient

from dinowiki_ml.corpus import ROOT, load_sources
from dinowiki_ml.embeddings import load_dense
from dinowiki_ml.main import create_app
from dinowiki_ml.supplements import RAW


def main():
    snapshot = json.loads((ROOT / RAW).read_bytes())
    slugs = {taxon["scientificName"]: slug for slug, taxon in load_sources().taxa.items()}
    probes = [(row["type_specimen"], slugs[row["taxon_name"]]) for row in snapshot["records"] if row.get("type_specimen")]
    print("encoder,mode,first,top_five,probes")
    for model in ("minilm", "bge"):
        with TestClient(create_app(dense_loader=lambda manifest: load_dense(manifest, model))) as client:
            if not client.get("/health").json()["discovery_semantic_ready"]:
                raise RuntimeError(f"Build the expanded {model} index before running the comparison.")
            for mode in ("keyword", "semantic", "hybrid"):
                first = top_five = 0
                for specimen, slug in probes:
                    reply = client.post("/search/text", json={"query": specimen, "mode": mode,
                                        "include_supplementary": True, "top_k": 5})
                    reply.raise_for_status()
                    matches = [row["taxon_slug"] == slug and row["record_type"] == "description"
                               for row in reply.json()["results"]]
                    first += bool(matches and matches[0])
                    top_five += any(matches)
                print(f"{model},{mode},{first},{top_five},{len(probes)}")


if __name__ == "__main__":
    main()
