"""Freeze source-located passages from the allowlisted papers."""

import argparse
import json
import re
from copy import deepcopy
from datetime import datetime
from pathlib import Path

from tokenizers import Tokenizer

from .corpus import INDEX, ROOT, CorpusError, digest, load_sources, unique_by
from .embeddings import MODELS, atomic_output, checked_bytes, load_dense, model_path
from .papers import CACHE, PAPERS, matches_frozen_envelope, verified_article
from .retrieval import BM25, ranked

RECEIPT = ROOT / "services/ml/sources/paper-passages.json"
LOCAL = INDEX.parent / "literature"
MASS_DATA = ROOT / "services/ml/sources/benson-2014-body-mass.json"
MASS_REFERENCE = "benson-2014-body-mass"
MASS_PMCID = "PMC4011683"
MASS_SECTION = "dataset-s1"
TOP_SECTIONS = {
    "PMC3192160": ("s1",),
    "PMC2617760": ("s1", "s2", "s3", "s4"),
    "PMC9374759": ("Sec1", "Sec2", "Sec14", "Sec15"),
    "PMC13644910": tuple(f"ar70126-sec-{i:04d}" for i in (1, 2, 3, 13, 24, 28, 39)),
    "PMC4640618": ("sec1", "sec2", "sec3", "sec4"),
    "PMC2762616": ("s1", "s2"),
    "PMC5385829": ("results", "discussion", "methods"),
    "PMC4528471": ("s3", "s4"),
    "PMC9711522": ("s2", "s3"),
    "PMC4605687": ("sec014", "sec145"),
    "PMC3290593": ("s3", "s4"),
    "PMC3061882": ("s3",),
    "PMC4387493": ("s3", "s4"),
    "PMC6527699": ("Sec2", "Sec5", "Sec7"),
    "PMC5712211": ("materials-and-methods", "results"),
}
EXCLUDED = {"fig", "table-wrap", "boxed-text", "disp-quote", "media", "supplementary-material", "graphic", "inline-graphic"}
TOKEN_BUDGET = 180
# These tables were visually checked against the source. Entries configure
# document layout and units only. The values always come from the article.
TABLES = {
    "PMC3192160": {"pone-0026037-t003": ("m", (1, 2, 4)), "pone-0026037-t006": ("kg", (1, 4))},
    "PMC13644910": {"ar70126-tbl-0001": ("N", (1, 2, 3, 4, 5, 6))},
    "PMC2762616": {"pone-0007626-t001": ("mm", (5, 6))},
    "PMC9711522": {"table6": ("kg", (4,)), "table7": ("m", (2,))},
    "PMC4605687": {"pone.0138352.t003": ("mm", (2,)), "pone.0138352.t004": ("mm", (1, 2))},
}


def paragraph_text(element):
    return " ".join("".join(element.itertext()).split())


def comparative_text(element, text):
    # In these lists the journal places numbered references immediately after
    # accession numbers. Keep the text and omit those citation markers.
    if not re.search(r"\bflanks?\b", text, re.I) or not re.search(r"\bfeature scales?\b", text, re.I):
        return text

    def without_superscripts(node):
        if node.tag == "sup" and re.fullmatch(r"\d+(?:\s*,\s*\d+)*", "".join(node.itertext())):
            return ""
        return (node.text or "") + "".join(without_superscripts(child) + (child.tail or "") for child in node)

    return " ".join(without_superscripts(element).split())


def child_sections(section):
    yield section
    for child in section.findall("sec"):
        yield from child_sections(child)


def allowed_paragraphs(article, pmcid):
    # Keep the parsed source intact for the other evidence readers.
    trailing = {"PMC9374759": "fig", "PMC4640618": "disp-formula"}.get(pmcid)
    if trailing:
        article = deepcopy(article)
    # PMC omits the section IDs in Erickson et al. Preserve the original
    # section locators by numbering body sections in document order.
    if pmcid == "PMC4640618":
        for index, section in enumerate(article.findall("./body//sec"), 1):
            section.attrib.setdefault("id", f"sec{index}")

    sections = {sec.get("id") or re.sub(r"[^a-z0-9]+", "-", (sec.findtext("title") or "").casefold()):
                sec for sec in article.findall("./body/sec")}
    for section_id in TOP_SECTIONS[pmcid]:
        if section_id not in sections:
            raise CorpusError(f"{pmcid} section {section_id} is missing")
        top = sections[section_id]
        for section in child_sections(top):
            identifier = section.get("id")
            title = section.find("title")
            if not identifier and title is not None and pmcid in {"PMC5385829", "PMC5712211"}:
                identifier = "heading-" + re.sub(r"[^a-z0-9]+", "-", paragraph_text(title).casefold()).strip("-")
            if not identifier or title is None:
                continue
            for position, paragraph in enumerate(section.findall("p"), 1):
                if pmcid == "PMC3192160" and (section is not top or position > 2):
                    continue
                # PMC nests some display blocks after the last word. Keep the
                # original prose offsets and never strip a block followed by text.
                while len(paragraph) and paragraph[-1].tag == trailing and not (paragraph[-1].tail or "").strip():
                    paragraph.remove(paragraph[-1])
                if any(node.tag in EXCLUDED for node in paragraph.iter()):
                    continue
                text = paragraph_text(paragraph)
                if text:
                    yield identifier, paragraph_text(title), position, comparative_text(paragraph, text)
    if pmcid == "PMC3192160":
        # The 2014 correction changes the growth analysis, but not the four
        # adult lengths summarized in the second skeletal-dimensions paragraph.
        skeletal = article.find(".//sec[@id='s2a']")
        if skeletal is not None and len(skeletal.findall("p")) >= 2:
            yield "s2a", "Skeletal dimensions", 2, paragraph_text(skeletal.findall("p")[1])


def table_rows(article, pmcid, taxon):
    for table_id, (unit, columns) in TABLES.get(pmcid, {}).items():
        wrapper = article.find(f".//table-wrap[@id='{table_id}']")
        if wrapper is None:
            raise CorpusError(f"{pmcid} is missing {table_id}")
        heads = wrapper.findall(".//table/thead/tr")
        head = heads[-1]
        headers = [paragraph_text(cell) for cell in head]
        title = paragraph_text(wrapper.find("label"))
        specimen_names = {}
        if pmcid == "PMC3192160":
            for row in article.findall(".//table-wrap[@id='pone-0026037-t001']//tbody/tr"):
                accession, _, nickname = paragraph_text(row[0]).partition(' "')
                specimen_names[nickname.rstrip('"')] = accession
        for position, row in enumerate(wrapper.findall(".//table/tbody/tr"), 1):
            if len(row) != len(headers) or any(cell.get("colspan", "1") != "1" for cell in row):
                continue
            cells = [paragraph_text(cell) for cell in row]
            if pmcid == "PMC3192160":
                name = cells[0]
                accession = specimen_names.get(name, "")
                historical = "historical identification, " if name.casefold() == "jane" else ""
                context = f"{historical}specimen {name} ({accession})"
            if table_id == "pone-0026037-t006":
                low, high = (cells[index] for index in columns)
                if low.isdigit() and high.isdigit():
                    yield table_id, f"{title}, row {position}", position * 100 + 1, (
                        f"{taxon} — {context}: whole-body mass {low}–{high} kg (minimum to maximum model)."
                    )
                continue
            if pmcid == "PMC2762616":
                # Keep source identifications. Do not apply a synonym to
                # specimens listed under a different taxon in the table.
                if not cells[0] or cells[1].casefold() != taxon.casefold():
                    continue
                context = f"specimen {cells[0]} ({cells[11]})"
            elif pmcid == "PMC13644910":
                context = f"specimen {headers[0].split(' muscle')[0]}, {cells[0].split(' (N)')[0]}"
            elif pmcid != "PMC3192160":
                context = ", ".join(cell for index, cell in enumerate(cells) if index not in columns
                                    and cell and not re.fullmatch(r"[\d.−–-]+|—", cell)
                                    and not headers[index].startswith(("Average density", "%")))
                if pmcid == "PMC4605687":
                    # These tables are measurements of the one specimen
                    # described in the article, which also records its nickname.
                    context = f"specimen Sophie (NHMUK PV R36730), {context}"
            for col in columns:
                raw_value = cells[col].removesuffix(" (est)")
                if not re.fullmatch(r"[~≈]?\s*\d+(?:[,.]\d+)*", raw_value) or not context:
                    continue
                label = re.sub(r"\s*\((?:m|mm|kg)\)$", "", headers[col])
                if pmcid == "PMC2762616":
                    label = f"{paragraph_text(heads[0][col])} {label}"
                elif pmcid == "PMC13644910":
                    label = "Total jaw muscle force" if label == "Total force" else f"Jaw muscle force ({label})"
                estimated = " (estimated)" if raw_value != cells[col] else ""
                text = f"{taxon} — {context}: {label} {raw_value} {unit}{estimated}."
                # Reserve separate locators for each value in the same row.
                yield table_id, f"{title}, row {position}", position * 100 + col + 1, text
    if pmcid == "PMC4528471":
        table_id = "RSBL20150215TB1"
        rows = article.findall(f".//table-wrap[@id='{table_id}']//tbody/tr")
        samples = {paragraph_text(row[0]): paragraph_text(row[3]) for row in rows if len(row) > 3}
        smallest, largest = samples["minimum convex hull"], samples["maximal model"]
        yield table_id, "Table 1, whole-body model range", 1, (
            f"{taxon} — whole-body mass across volumetric models: {smallest}–{largest} kg "
            "(minimum convex hull to maximal model)."
        )
    if pmcid == "PMC6527699":
        yield from growth_mass_rows(article, taxon)


def growth_mass_rows(article, taxon):
    """Bind the two central mass estimates to their own growth-stage row."""
    table_id = "Tab1"
    table = article.find(f".//table-wrap[@id='{table_id}']")
    if table is None:
        raise CorpusError("The growth study lacks Table 1")
    header = [[paragraph_text(cell) for cell in row] for row in table.findall(".//thead/tr")]
    if not header or header[0][-2:] != ["Spline-based reconstruction", "Convex Hull"] or "Average" not in header[-1]:
        raise CorpusError("The growth study's modeled-mass columns changed")
    in_mass = False
    for position, row in enumerate(table.findall(".//tbody/tr"), 1):
        cells = [paragraph_text(cell) for cell in row]
        if len(cells) == 1:
            in_mass = cells[0] == "Body mass (kg)"
            continue
        if not in_mass:
            continue
        if len(cells) != 7 or cells[0] not in {"Hatchling", "Yearling", "Adult"}:
            raise CorpusError("A growth study mass row lost its stage or value columns")
        for column, method in [(4, "average spline-based model"), (6, "convex hull model")]:
            value = cells[column]
            if not re.fullmatch(r"\d+(?:\.\d+)?", value):
                raise CorpusError("A growth study mass value is not numeric")
            yield table_id, f"Table 1, body mass row {position}", position * 100 + column + 1, (
                f"{taxon} — {cells[0].lower()} {method}: estimated whole-body mass {value} kg."
            )


def tokenizers():
    result = []
    for model, spec in MODELS.items():
        tokenizer = Tokenizer.from_buffer(checked_bytes(model_path(model) / "tokenizer.json", spec.tokenizer_sha256))
        tokenizer.no_truncation()
        tokenizer.no_padding()
        result.append(tokenizer)
    return result


def spans(text, encoders, budget=TOKEN_BUDGET):
    if not isinstance(budget, int) or budget < 1:
        raise ValueError("Passage capacity must be a positive integer")
    start = 0
    while start < len(text):
        remaining = text[start:]
        stop = len(remaining)
        for encoder in encoders:
            encoding = encoder.encode(remaining, add_special_tokens=False)
            if len(encoding.ids) > budget:
                stop = min(stop, encoding.offsets[budget][0])
        if stop < len(remaining):
            endings = [m.end() for m in re.finditer(r"[.!?](?=\s)", remaining[:stop + 1]) if m.end() >= stop // 2]
            if endings:
                stop = endings[-1]
            else:
                space = remaining.rfind(" ", 0, stop + 1)
                if space > 0:
                    stop = space
        value = remaining[:stop].rstrip()
        if not value:
            raise CorpusError("Unable to split a source paragraph within the token budget")
        yield start, start + len(value)
        start += stop
        while start < len(text) and text[start].isspace():
            start += 1


def fingerprint(payload):
    return digest(json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode())


def published_mass_rows(dataset, sources, slug):
    name = sources.taxa[slug]["scientificName"]
    rows = [row for row in dataset["rows"] if row["taxon"] == name]
    if not rows:
        return
    values = [float(value) for row in rows for value in row["mass_kg"]]
    # Match the precision justified by the limb-bone scaling method.
    display = lambda value: f"{float(f'{value:.3g}'):.8f}".rstrip("0").rstrip(".")
    low, high = display(min(values)), display(max(values))
    estimate = low if low == high else f"{low}–{high}"
    positions = ", ".join(str(row["row"]) for row in rows)
    yield MASS_SECTION, f"Dataset S1 · {dataset['sheet']} · rows {positions}", rows[0]["row"], (
        f"{name}: estimated body mass from limb-bone scaling {estimate} kg. "
        "Values summarize specimens and model assumptions in this dataset."
    )


def collect(cache=CACHE, *, freeze=False):
    pinned = {} if freeze else json.loads(RECEIPT.read_bytes())["articles"]
    sources = load_sources(ROOT, catalog=True)
    receipts = unique_by(json.loads((cache / "access.json").read_bytes()), "pmcid")
    encoders = tokenizers()
    metadata, records, local_text, access_times = {}, [], {}, {}
    for pmcid in PAPERS:
        article, info = verified_article(cache, pmcid, receipts[pmcid], sources.references)
        # Keep the frozen record ID only when the complete original XML
        # checksum can be reproduced. The raw access receipt stays intact.
        expected = pinned.get(pmcid, {}).get("sha256")
        if expected and expected != info["sha256"]:
            raw = (cache / f"{pmcid}.xml").read_bytes()
            if digest(raw) != info["sha256"] or not matches_frozen_envelope(pmcid, raw, expected):
                raise CorpusError(f"{pmcid} differs from the frozen XML")
            info["sha256"] = expected
        ref_id = info["reference_id"]
        slugs = [slug for slug, dossier in sources.dossiers.items() if ref_id in dossier["referenceIds"]]
        if not slugs:
            raise CorpusError(f"{ref_id} has no atlas dossier association")
        access_times[pmcid] = info.pop("accessed_at")
        metadata[pmcid] = info
        for slug in slugs:
            genus, species = sources.taxa[slug]["scientificName"].split()
            mention = re.compile(rf"\b(?:{re.escape(genus)}\b|{genus[0]}\.\s*{re.escape(species)}\b)", re.I)
            measurements = TABLES.get(pmcid, {})
            units = [*allowed_paragraphs(article, pmcid), *table_rows(article, pmcid, sources.taxa[slug]["scientificName"])]
            for section, title, number, paragraph in units:
                contextual = (pmcid == "PMC3192160" or section in measurements
                              or (pmcid, section) in {("PMC5385829", "heading-body-dimensions"),
                                                       ("PMC4528471", "RSBL20150215TB1"), ("PMC4387493", "s3"),
                                                       ("PMC4640618", "sec8")})
                if not contextual and not mention.search(paragraph):
                    continue
                for start, end in spans(paragraph, encoders):
                    text = paragraph[start:end]
                    if not contextual and not mention.search(text):
                        continue
                    uid = f"passage:{slug}:{pmcid}:{section}:{number}:{start}-{end}"
                    if uid in local_text:
                        raise CorpusError(f"Duplicate passage locator {uid}")
                    records.append(dict(id=uid, taxon_slug=slug, reference_id=ref_id, pmcid=pmcid,
                                        section=section, title=title, paragraph=number, char_start=start, char_end=end,
                                        content_hash=digest(text.encode()), review_layer="supplementary"))
                    local_text[uid] = text
    if {r["pmcid"] for r in records} != set(PAPERS):
        raise CorpusError("At least one allowlisted paper yielded no eligible passage")
    dataset = json.loads(MASS_DATA.read_bytes())
    ref = sources.references[MASS_REFERENCE]
    metadata[MASS_PMCID] = {"pmcid": MASS_PMCID, "doi": ref["doi"], "sha256": dataset["workbook_sha256"],
                            "source_url": dataset["source_url"], "reference_id": MASS_REFERENCE,
                            "title": ref["title"], "authors": ref["authors"], "license_url": dataset["license_url"]}
    access_times[MASS_PMCID] = dataset["accessed_at"]
    for slug, record in sources.dossiers.items():
        if MASS_REFERENCE not in record["referenceIds"]:
            continue
        for section, title, number, text in published_mass_rows(dataset, sources, slug):
            uid = f"passage:{slug}:{MASS_PMCID}:{section}:{number}:0-{len(text)}"
            records.append(dict(id=uid, taxon_slug=slug, reference_id=MASS_REFERENCE, pmcid=MASS_PMCID,
                                section=section, title=title, paragraph=number, char_start=0, char_end=len(text),
                                content_hash=digest(text.encode()), review_layer="supplementary"))
            local_text[uid] = text
    payload = {"format": 1, "articles": metadata, "passages": records}
    version = fingerprint(payload)
    return {"version": version, **payload}, {"version": version, "accessed_at": access_times, "text": local_text}


def write_json(path: Path, value):
    path.parent.mkdir(exist_ok=True, parents=True)
    with atomic_output(path) as dest:
        dest.write((json.dumps(value, ensure_ascii=False, indent=2) + "\n").encode())


def literature_manifest(receipt=RECEIPT, directory=LOCAL, *, sources=None):
    manifest = json.loads(receipt.read_bytes())
    version = manifest.pop("version")
    if version != fingerprint(manifest):
        raise CorpusError("Literature metadata differs from its freeze")
    local = json.loads((directory / f"{version}.json").read_bytes())
    unique_by(manifest["passages"], "id")
    if (local["version"] != version or set(local["text"]) != {row["id"] for row in manifest["passages"]}
            or set(local["accessed_at"]) != set(manifest["articles"])):
        raise CorpusError("Local literature text and metadata describe different versions")
    for pmcid, article in manifest["articles"].items():
        if datetime.fromisoformat(local["accessed_at"][pmcid]).tzinfo is None:
            raise CorpusError(f"{pmcid} has no dated access receipt")
        if sources is not None:
            reference = sources.references.get(article["reference_id"])
            if not reference or any(reference[k] != article[k] for k in ("doi", "authors", "title")):
                raise CorpusError(f"{pmcid} differs from the atlas bibliography")
    rows = []
    for meta in manifest["passages"]:
        text = local["text"][meta["id"]]
        if digest(text.encode()) != meta["content_hash"]:
            raise CorpusError(f"Paper passage {meta['id']} differs from the freeze")
        source = manifest["articles"][meta["pmcid"]]
        if sources is not None:
            dossier = sources.dossiers.get(meta["taxon_slug"])
            if not dossier or source["reference_id"] not in dossier["referenceIds"]:
                raise CorpusError(f"{meta['id']} has no matching atlas reference")
        locator = f"{meta['section']}/p[{meta['paragraph']}]@{meta['char_start']}:{meta['char_end']}"
        rows.append({**meta, "record_type": "passage", "text": text, "search_text": text,
                     "record_version": source["sha256"], "source_ids": [source["reference_id"]],
                     "locator": locator, "href": f"/taxa/{meta['taxon_slug']}",
                     "provenance": {"source_id": source["reference_id"], "source_url": source["source_url"],
                                    "attribution": ", ".join(source["authors"]), "license_url": source["license_url"],
                                    "license": ("CC0 1.0" if source["license_url"].endswith("/zero/1.0/")
                                                else "CC " + source["license_url"].split("/")[-3].upper() + " 4.0"),
                                    "accessed_at": local["accessed_at"][meta["pmcid"]], "content_hash": meta["content_hash"]}})
    return {"scope": "literature", "corpus_version": version, "records": rows}


def search(query, limit, mode, model):
    manifest = literature_manifest()
    dense = None if mode == "keyword" else load_dense(manifest, model)
    if mode == "semantic" and dense is None:
        raise CorpusError(f"The literature {model} index needs to be built locally")
    if mode == "hybrid" and dense is None:
        mode = "keyword"
        print("Using keyword search because the selected literature embedding index is unavailable.")
    for hit in ranked(BM25(manifest["records"]), dense, query, mode)[:limit]:
        row = hit.row
        source = row["provenance"]
        print(f"Unreviewed literature · {row['reference_id']} · {source['attribution']} · {source['license']}")
        print(f"{source['source_url']} · {row['section']} paragraph {row['paragraph']}, characters {row['char_start']}–{row['char_end']}")
        print(row["search_text"] + "\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="action", required=True)
    sub.add_parser("freeze")
    sub.add_parser("build")
    lookup = sub.add_parser("search")
    lookup.add_argument("query")
    lookup.add_argument("--mode", choices=("keyword", "semantic", "hybrid"), default="keyword")
    lookup.add_argument("--model", choices=MODELS, default="minilm")
    lookup.add_argument("--limit", type=int, choices=range(1, 21), default=5, metavar="1–20")
    args = parser.parse_args()
    if args.action == "search":
        search(args.query, args.limit, args.mode, args.model)
        return
    manifest, local = collect(freeze=args.action == "freeze")
    if args.action == "build" and manifest != json.loads(RECEIPT.read_bytes()):
        raise CorpusError("The sources or passage extraction differ from the recorded literature freeze")
    write_json(LOCAL / f"{manifest['version']}.json", local)
    if args.action == "freeze":
        write_json(RECEIPT, manifest)
    print(f"{len(manifest['passages'])} unreviewed passages from {len(manifest['articles'])} articles: {manifest['version']}")


if __name__ == "__main__":
    main()
