"""Build the current catalog or the frozen Tier 1 corpus from the atlas sources."""

import hashlib
import json
import os
import tempfile
from collections import defaultdict
from dataclasses import asdict, dataclass
from functools import cached_property
from pathlib import Path

from .retrieval import words

ROOT = Path(__file__).resolve().parents[3]
INDEX = Path(__file__).resolve().parents[1] / ".artifacts" / "tier1.json"
CATALOG_INDEX = INDEX.with_name("catalog.json")
FROZEN_ROOT = INDEX.parent.parent / "evaluation" / "sources"
TAXA = "data/taxa/index.json"
REFERENCES = "data/references/references.json"
CATALOG = "data/taxa/research-dossiers.json"
# The original two dossiers are the source files pinned by the Tier 1 evaluation.
DOSSIERS = ("triceratops-horridus", "tyrannosaurus-rex")
FORMAT_VERSION = 1


class CorpusError(ValueError):
    """The local source or generated artifact cannot be used as evidence."""


def digest(content: bytes) -> str:
    return hashlib.sha256(content).hexdigest()


def dossier_path(slug: str) -> str:
    return f"data/taxa/records/{slug}.json"


def unique_by(rows: list, key: str) -> dict:
    result = {}
    for row in rows:
        value = row[key]
        if value in result:
            raise CorpusError(f"duplicate {key}: {value}")
        result[value] = row
    return result


@dataclass
class Sources:
    version: str
    hashes: dict[str, str]
    taxa: dict
    dossiers: dict
    references: dict
    base_taxa: dict
    archived_slugs: frozenset[str] = frozenset()

    @cached_property
    def subject_terms(self):
        """Index aliases and family names once for this validated source snapshot."""
        names = defaultdict(set)
        groups = defaultdict(set)
        for slug, taxon in self.taxa.items():
            scientific = taxon["scientificName"]
            for alias in (scientific, scientific.split()[0], taxon["commonName"], *taxon["aliases"]):
                if alias:
                    names[tuple(words(alias))].add(slug)
        # Family terms narrow the examples to reviewed members of that family.
        for slug, record in self.dossiers.items():
            if slug in self.archived_slugs:
                continue
            for family in record["classification"]:
                if family.endswith("idae"):
                    stem = family.casefold()[:-4]
                    groups[(family.casefold(),)].add(slug)
                    nouns = [stem + "id"]
                    if stem.endswith("saur"):
                        nouns.append(stem)
                    for noun in nouns:
                        for form in (noun, noun + "s"):
                            groups[(form,)].add(slug)
        return names, groups, max(map(len, names), default=1)


def load_sources(root: Path | None = None, *, catalog: bool = False) -> Sources:
    if root is None:
        root = ROOT if catalog else FROZEN_ROOT
    paths = [TAXA, REFERENCES, *(dossier_path(slug) for slug in DOSSIERS)]
    if catalog:
        paths.append(CATALOG)
    parsed, hashes = {}, {}
    for name in sorted(paths):
        raw = (root / name).read_bytes()
        parsed[name] = json.loads(raw)
        hashes[name] = digest(raw)
    manifest = "".join(f"{value}  {path}\n" for path, value in hashes.items()).encode()
    if root == FROZEN_ROOT and manifest != (root.parent / "sources.sha256").read_bytes():
        raise CorpusError("Tier 1 sources differ from the frozen receipt")
    base_taxa = unique_by(parsed[TAXA], "slug")
    taxa = base_taxa.copy()
    extra = parsed.get(CATALOG, {"records": [], "references": []})
    replacements = extra.get("replaces", {})
    refs = unique_by([*parsed[REFERENCES], *extra["references"]], "id")
    dossiers = {slug: parsed[dossier_path(slug)] for slug in DOSSIERS}
    additional_dossiers = unique_by(extra["records"], "slug")
    if (not replacements.keys() <= additional_dossiers.keys()
            or replacements.keys() & base_taxa.keys()
            or not set(replacements.values()) <= base_taxa.keys()
            or len(set(replacements.values())) != len(replacements)):
        raise CorpusError("catalog replacements must match distinct existing taxa to new dossiers")
    for slug, dossier in additional_dossiers.items():
        taxon = taxa.get(slug)
        if slug in replacements:
            taxon = {key: dossier[key] for key in (
                "slug", "scientificName", "commonName", "aliases", "taxonomicStatus", "acceptedSlug",
            )} | {"status": "index_only"}
        if (slug in dossiers or not taxon or taxon["status"] != "index_only"
                or dossier["scientificName"] != taxon["scientificName"]):
            raise CorpusError(f"catalog dossier does not match the indexed species: {slug}")
        taxa[slug] = {**taxon, "status": dossier["status"]}
        dossiers[slug] = dossier
    for slug, dossier in dossiers.items():
        if (dossier["slug"] != slug or slug not in taxa or dossier["status"] != taxa[slug]["status"]
                or dossier["scientificName"] != taxa[slug]["scientificName"]):
            raise CorpusError(f"registration or status mismatch for {slug}")
        if dossier["status"] not in {"research_available", "reconstruction_available"}:
            raise CorpusError(f"unpublished dossier in registry: {slug}")
        claims = unique_by(dossier["claims"], "id")
        used = set(dossier["referenceIds"])
        for measurement in dossier["measurements"]:
            if (ref := measurement.get("referenceId")) and ref not in used:
                raise CorpusError(f"unregistered measurement source in {slug}: {ref}")
        for claim in claims.values():
            used.update(claim["referenceIds"])
        if missing := used.difference(refs):
            raise CorpusError(f"unresolved references in {slug}: {sorted(missing)}")
    return Sources(digest(manifest), hashes, taxa, dossiers, refs, base_taxa, frozenset(replacements.values()))


@dataclass(frozen=True)
class Record:
    id: str
    record_type: str
    taxon_slug: str
    record_version: str
    locator: str
    title: str
    text: str
    search_text: str
    source_ids: list[str]
    source_path: str
    source_hash: str
    href: str
    review_layer: str
    char_start: int
    char_end: int


def field_units(dossier: dict):
    for key, title in (("summary", "Overview"), ("discovery", "Discovery"),
                       ("fossilBasis", "Fossil basis"), ("diet", "Diet")):
        yield key, title, dossier[key]
    time = dossier["temporalRange"]
    yield "temporalRange", "Time range", f"{time['label']} ({time['maxMa']:g}–{time['minMa']:g} Ma)"
    for index, place in enumerate(dossier["localities"]):
        yield f"localities/{index}", "Locality", place
    for index, item in enumerate(dossier["measurements"]):
        yield f"measurements/{index}", item["label"], f"{item['label']}: {item['value']}"


def build_records(sources: Sources) -> list[Record]:
    records = []
    for slug, taxon in sources.taxa.items():
        name = taxon["scientificName"]
        href = f"/taxa/{slug}"
        names = " ".join(filter(None, [name, taxon["commonName"], *taxon["aliases"]]))
        taxon_path = TAXA if slug in sources.base_taxa else CATALOG
        records.append(Record(f"taxon:{slug}", "taxon", slug, sources.hashes[taxon_path], slug,
                              name, name, names, [], taxon_path, sources.hashes[taxon_path], href,
                              "taxon_index", 0, len(name)))
        if slug not in sources.dossiers:
            continue
        dossier = sources.dossiers[slug]
        version = dossier["recordVersion"]
        path = dossier_path(slug) if slug in DOSSIERS else CATALOG
        for claim in dossier["claims"]:
            claim_id, title, statement = claim["id"], claim["topic"], claim["claim"]
            unit = "\n".join(filter(None, [statement, claim.get("competingInterpretation")]))
            records.append(Record(f"claim:{slug}:{claim_id}:{version}", "claim", slug, version,
                                  claim_id, title, statement, f"{name}\n{title}\n{unit}",
                                  claim["referenceIds"], path, sources.hashes[path],
                                  f"{href}#claim-{claim_id}", "reviewed_dossier", 0, len(unit)))
        measurement_refs = {f"measurements/{i}": [m["referenceId"]] for i, m in enumerate(dossier["measurements"])
                            if m.get("referenceId")}
        for key, title, unit in field_units(dossier):
            records.append(Record(f"field:{slug}:{key}:{version}", "field", slug, version,
                                  f"/{key}", title, unit, f"{name}\n{title}\n{unit}",
                                  measurement_refs.get(key, []), path, sources.hashes[path], href, "reviewed_dossier", 0, len(unit)))
    return records


def build_index(root: Path | None = None, target: Path | None = None, *, catalog: bool = False) -> dict:
    sources = load_sources(root, catalog=catalog)
    target = target or (CATALOG_INDEX if catalog else INDEX)
    rows = [asdict(record) for record in build_records(sources)]
    unique_by(rows, "id")
    manifest = {"format_version": FORMAT_VERSION, "corpus_version": sources.version,
                "sources": sources.hashes, "records": rows}
    if catalog:
        manifest["scope"] = "catalog"
    target.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=target.parent, delete=False) as handle:
        pending = Path(handle.name)
        try:
            handle.write(json.dumps(manifest, ensure_ascii=False, indent=2).encode())
            handle.flush()
            os.fsync(handle.fileno())
        except BaseException:
            pending.unlink(missing_ok=True)
            raise
    try:
        os.replace(pending, target)
    finally:
        pending.unlink(missing_ok=True)
    return manifest


def index_status(sources: Sources, target: Path = INDEX) -> tuple[str, dict | None]:
    if not target.exists():
        return "missing", None
    try:
        manifest = json.loads(target.read_bytes())
        if manifest["format_version"] != FORMAT_VERSION:
            return "incompatible", None
        if manifest["corpus_version"] != sources.version or manifest["sources"] != sources.hashes:
            return "stale", None
        if manifest.get("scope") != ("catalog" if CATALOG in sources.hashes else None):
            return "invalid", None
        # The small corpus permits a full validation, including text and link integrity.
        if manifest["records"] != [asdict(record) for record in build_records(sources)]:
            return "invalid", None
    except (OSError, ValueError, KeyError, TypeError):
        return "invalid", None
    return "ready", manifest


if __name__ == "__main__":
    import argparse
    from collections import Counter

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--catalog", action="store_true", help="Build the running atlas corpus.")
    args = parser.parse_args()
    built = build_index(catalog=args.catalog)
    print(built["corpus_version"], dict(Counter(row["record_type"] for row in built["records"])))
