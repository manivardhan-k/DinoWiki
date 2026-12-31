"""Freeze PBDB species descriptions for discovery search."""

import json
from pathlib import Path
from tempfile import NamedTemporaryFile

from .corpus import ROOT, CorpusError, Sources, digest, load_sources, unique_by

RAW = "services/ml/sources/pbdb-taxa.json"
FROZEN = "services/ml/sources/pbdb-descriptions.json"
CC0 = "https://creativecommons.org/publicdomain/zero/1.0/"
FIELDS = "attr,class,app,ecospace,etbasis,refattr,type,entname"


def description(row: dict) -> str:
    name = row["taxon_name"]
    family = row.get("family")
    sentences = []
    if family and not family.startswith("NO_"):
        sentences.append(f"{name} is assigned to the family {family}.")
    early, late = row.get("early_interval"), row.get("late_interval")
    if early:
        if late and late != early:
            sentences.append(f"PBDB lists the earliest occurrence interval as {early} and the latest as {late}.")
        else:
            sentences.append(f"PBDB lists {early} as the earliest occurrence interval.")
    if row.get("type_specimen"):
        part = row.get("type_body_part")
        kind = f" ({part})" if part and part != "other" else ""
        sentences.append(f"The type specimen is {row['type_specimen']}{kind}.")
    if row.get("diet") and row.get("diet_basis"):
        sentences.append(f"PBDB assigns the diet category “{row['diet']}” on the basis of {row['diet_basis']}.")
    if not sentences:
        raise CorpusError(f"PBDB has no usable description for {name}")
    return " ".join(sentences)


def _catalog(sources: Sources, root: Path) -> tuple[dict, dict[str, str]]:
    raw = (root / RAW).read_bytes()
    snapshot = json.loads(raw)
    if (snapshot["data_provider"] != "The Paleobiology Database" or snapshot["license_url"] != CC0
            or snapshot["data_license"] != "Creative Commons CC0"):
        raise CorpusError("The PBDB source or license differs from the frozen attribution.")
    by_name = unique_by(snapshot["records"], "taxon_name")
    unique_by(snapshot["records"], "accepted_no")
    taxa = {slug: taxon for slug, taxon in sources.base_taxa.items() if taxon["status"] == "index_only"}
    if set(by_name) != {taxon["scientificName"] for taxon in taxa.values()}:
        raise CorpusError("The PBDB snapshot and the index-only atlas species differ.")
    records = []
    specimens = {}
    for slug, taxon in sorted(taxa.items()):
        name = taxon["scientificName"]
        row = by_name[name]
        number = row["accepted_no"]
        if (row["taxon_rank"] != "species" or row["accepted_rank"] != "species"
                or row["accepted_name"] != name or row["orig_no"] != number or not number.isdecimal()):
            raise CorpusError(f"PBDB record is not an accepted species match for {name}")
        locator = f"pbdb:{number}"
        if specimen := row.get("type_specimen"):
            specimens[locator] = specimen
        text = description(row)
        records.append({
            "taxon_slug": slug, "text": text,
            "provenance": {
                "source_id": locator,
                "source_url": f"https://paleobiodb.org/data1.2/taxa/single.json?id={number}&vocab=pbdb&show={FIELDS}",
                "attribution": snapshot["data_provider"], "license": "CC0 1.0", "license_url": CC0,
                "accessed_at": snapshot["access_time"], "content_hash": digest(text.encode()),
            },
        })
    body = {"source_sha256": digest(raw), "records": records}
    version = digest(json.dumps(body, sort_keys=True, ensure_ascii=False, separators=(",", ":")).encode())
    return {"version": version, **body}, specimens


def catalog(sources: Sources, root: Path) -> dict:
    frozen, _ = _catalog(sources, root)
    return frozen


def search_manifest(core: dict, sources: Sources, root: Path) -> dict:
    frozen = json.loads((root / FROZEN).read_bytes())
    generated, specimens = _catalog(sources, root)
    if frozen != generated:
        raise CorpusError("The supplementary freeze differs from the PBDB snapshot. Inspect the sources and refreeze.")
    extras = []
    for entry in frozen["records"]:
        slug, text, provenance = entry["taxon_slug"], entry["text"], entry["provenance"]
        locator = provenance["source_id"]
        extras.append(dict(
            id=f"description:{slug}:{locator}", record_type="description", taxon_slug=slug,
            record_version=provenance["content_hash"], locator=locator, title="Species description",
            text=text, search_text=sources.taxa[slug]["scientificName"] + "\n" + text,
            type_specimen=specimens.get(locator),
            source_ids=[locator], source_path=RAW, source_hash=frozen["source_sha256"],
            href=f"/taxa/{slug}", review_layer="supplementary", char_start=0, char_end=len(text),
            provenance=provenance,
        ))
    version = digest(f"{core['corpus_version']}\n{frozen['version']}\n".encode())
    scope = "catalog-discovery" if core.get("scope") == "catalog" else "discovery"
    return {"scope": scope, "corpus_version": version, "supplementary_version": frozen["version"],
            "records": [*core["records"], *extras]}


def main():
    frozen = catalog(load_sources(ROOT), ROOT)
    path = ROOT / FROZEN
    with NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent, delete=False) as handle:
        pending = Path(handle.name)
        try:
            json.dump(frozen, handle, indent=2, ensure_ascii=False)
            handle.write("\n")
        except BaseException:
            pending.unlink(missing_ok=True)
            raise
    try:
        pending.replace(path)
    finally:
        pending.unlink(missing_ok=True)
    print(f"{len(frozen['records'])} supplementary descriptions frozen at {frozen['version']}")


if __name__ == "__main__":
    main()
