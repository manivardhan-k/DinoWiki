import json
import shutil
from io import BytesIO
from unittest.mock import Mock
from urllib.error import HTTPError
from xml.etree import ElementTree as ET

import pytest
from fastapi.testclient import TestClient

from dinowiki_ml import papers
from dinowiki_ml.answers import question_scope
from dinowiki_ml.corpus import ROOT, CorpusError, build_index, digest, load_sources
from dinowiki_ml.main import create_app
from dinowiki_ml.paper_passages import (
    MASS_DATA, MASS_PMCID, RECEIPT, TOKEN_BUDGET, allowed_paragraphs, collect, fingerprint, literature_manifest,
    published_mass_rows, spans, table_rows, tokenizers, write_json,
)
from dinowiki_ml.papers import CACHE, PAPERS, inspect_xml, matches_frozen_envelope, verified_article
from dinowiki_ml.reader_answers import paper_answer
from dinowiki_ml.retrieval import BM25


def test_pmc_retries_transient_failures_before_returning_original_bytes(monkeypatch):
    responses = Mock(side_effect=[HTTPError("url", 429, "busy", {}, None), TimeoutError(), BytesIO(b"article")])
    pauses = []
    monkeypatch.setattr(papers, "urlopen", responses)
    monkeypatch.setattr(papers.time, "sleep", pauses.append)
    assert papers.download("url") == b"article"
    assert pauses == [10, 30]


@pytest.mark.parametrize("status, attempts", [(404, 1), (503, 5)])
def test_pmc_stops_on_permanent_error_or_after_last_retry(monkeypatch, status, attempts):
    responses = Mock(side_effect=HTTPError("url", status, "unavailable", {}, None))
    monkeypatch.setattr(papers, "urlopen", responses)
    monkeypatch.setattr(papers.time, "sleep", lambda _: None)
    with pytest.raises(HTTPError) as raised:
        papers.download("url")
    assert raised.value.code == status
    assert responses.call_count == attempts


def test_paper_api_filters_exact_sources_keeps_ask_separate_and_reports_a_damaged_index(tmp_path):
    shutil.copytree(ROOT / "data", tmp_path / "data")
    target = tmp_path / "artifacts/tier1.json"
    build_index(tmp_path, target)
    original = json.loads(RECEIPT.read_bytes())
    sample = original["passages"][0].copy()
    text = "Synthetic specimen fixture."
    sample.update(char_end=len(text), content_hash=digest(text.encode()))
    pmcid = sample["pmcid"]
    body = {"format": 1, "passages": [sample], "articles": {pmcid: original["articles"][pmcid]}}
    version = fingerprint(body)
    write_json(tmp_path / "services/ml/sources/paper-passages.json", {"version": version, **body})
    path = target.parent / f"literature/{version}.json"
    local = {"version": version, "accessed_at": {pmcid: "2026-12-05T12:00:00+00:00"}, "text": {sample["id"]: text}}
    write_json(path, local)
    client = TestClient(create_app(tmp_path, target, dense_loader=lambda _: None))
    query = {"query": "Synthetic specimen fixture", "filters": {"record_types": ["passage"], "reference_id": sample["reference_id"]}}
    health = client.get("/health").json()
    assert health["literature_status"] == "ready" and health["literature_records"] == 1
    result = client.post("/search/text", json=query).json()
    assert result["mode"] == "keyword" and result["corpus_version"] == version
    row, = result["results"]
    assert row["text"] == text and row["record_type"] == "passage" and row["review_layer"] == "supplementary"
    assert row["passage_location"]["char_end"] == len(text) and row["references"][0]["id"] == sample["reference_id"]
    assert client.post("/search/text", json=query | {"mode": "semantic"}).status_code == 503
    mixed = client.post("/search/text", json={**query, "filters": {"record_types": ["claim", "passage"]}}).json()
    assert mixed["corpus_version"] != version and any(r["record_type"] == "passage" for r in mixed["results"])
    ask = {"query": "What is known about Velociraptor skin?"}
    before = client.post("/ask", json=ask).json()
    assert before["insufficient_evidence"] and all(r["record_type"] != "passage" for r in before["closest_evidence"])
    local["text"][sample["id"]] = "Changed."
    write_json(path, local)
    assert client.get("/health").json()["literature_status"] == "invalid"
    assert client.post("/search/text", json=query).status_code == 503
    assert client.post("/ask", json=ask).json() == before


def test_frozen_oai_envelope_allows_only_a_valid_response_date_change():
    pmcid = "PMC6527699"
    frozen_date = b"2026-12-13T22:57:47Z"
    fresh_date = b"2026-12-17T01:02:03Z"
    frozen = (
        b'<OAI-PMH xmlns="http://www.openarchives.org/OAI/2.0/">'
        b"<responseDate>" + frozen_date + b"</responseDate>"
        b"<request>Test</request><metadata>original</metadata></OAI-PMH>"
    )
    expected_hash = digest(frozen)
    fresh = frozen.replace(frozen_date, fresh_date)
    assert matches_frozen_envelope(pmcid, fresh, expected_hash)
    for invalid in (
        fresh.replace(b"original", b"Original"),
        fresh.replace(b"<request>Test", b"<request>Best"),
        fresh.replace(b"<responseDate>" + fresh_date + b"</responseDate>", b""),
        fresh.replace(fresh_date, b"2026-13-17T01:02:03Z"),
    ):
        assert not matches_frozen_envelope(pmcid, invalid, expected_hash)

    article = b"<article><responseDate>" + frozen_date + b"</responseDate></article>"
    assert not matches_frozen_envelope(pmcid, article.replace(frozen_date, fresh_date), digest(article))


def test_lacovara_accepts_only_the_reviewed_pmc_history_update():
    header = b"<OAI-PMH><responseDate>2026-12-12T16:10:59Z</responseDate>"
    event = b'<event event-type="pmc-last-change"><date iso-8601-date="'
    original = event + b'2017-04-15 00:07:24.950"><day>15</day><month>04</month><year>2017</year></date></event>'
    revision = event + b'2026-12-29 23:04:55.930"><day>29</day><month>12</month><year>2026</year></date></event>'
    body = b"<body>Evidence</body></OAI-PMH>"
    expected = digest(header + original + body)
    fresh = header.replace(b"2026-12-12", b"2026-12-31") + revision + body
    assert matches_frozen_envelope("PMC5385829", fresh, expected)
    assert not matches_frozen_envelope("PMC4528471", fresh, expected)
    assert not matches_frozen_envelope("PMC5385829", fresh.replace(b"55.930", b"55.931"), expected)
    assert not matches_frozen_envelope("PMC5385829", fresh.replace(b"Evidence", b"Modified"), expected)


def test_article_identity_and_license_must_be_in_the_article_metadata():
    ident = "PMC3192160"
    ref, doi, _ = PAPERS[ident]
    sample = f"""<article xmlns:xlink="http://www.w3.org/1999/xlink"><front><article-meta>
        <article-id pub-id-type="pmcid">{ident}</article-id><article-id pub-id-type="doi">{doi}</article-id>
        <permissions><license xlink:href="http://creativecommons.org/licenses/by/4.0/"/></permissions>
        </article-meta></front><body><p>Example.</p></body></article>""".encode()
    refs = {ref: {"doi": doi}}
    _, license_url = inspect_xml(sample, ident, refs)
    assert license_url == "https://creativecommons.org/licenses/by/4.0/"
    for invalid in [sample.replace(b"by/4.0", b"by-nc/4.0"), sample.replace(b"PMC3192160", b"PMC2"),
                    sample.replace(b"permissions", b"back-matter"), sample.replace(b"<p>Example.</p>", b"")]:
        with pytest.raises(CorpusError):
            inspect_xml(invalid, ident, refs)


def test_workbook_passages_credit_the_dataset_license(reader_data):
    records = literature_manifest()["records"]
    estimates = [row for row in records if row["pmcid"] == MASS_PMCID]
    assert len(estimates) == 35
    for row in estimates:
        source = row["provenance"]
        assert source["source_url"] == "https://doi.org/10.1371/journal.pbio.1001853.s011"
        assert source["license"] == "CC BY 4.0"
        assert source["license_url"] == "https://creativecommons.org/licenses/by/4.0/"


def test_paper_answers_ground_the_finding_in_the_named_species():
    sources = load_sources(catalog=True)
    manifest = literature_manifest(sources=sources)
    sparse = BM25(manifest["records"])
    query = "Which tissues formed high cutting edges on Triceratops teeth?"

    def select(_, options):
        assert options and all("Triceratops dental batteries" in item["text"] for item in options)
        return 1

    result = paper_answer(sparse, None, query, sources, manifest["corpus_version"],
                          question_scope(query, sources), selector=select)
    excerpt = result["segments"][0]["text"]
    assert "enamel, mantle dentine, and orthodentine" in excerpt
    assert result["evidence"][0]["locator"].startswith("sec2/p[4]@")
    assert excerpt in result["evidence"][0]["text"]


def test_correction_excludes_later_introduction_results_and_nested_material():
    root = ET.fromstring("""<article><body><sec id="s1"><title>Introduction</title>
      <p>First <italic>sentence</italic>.</p><p>Second paragraph.</p><p>Withheld.</p>
      <sec id="inner"><title>Nested</title><p>Withheld.</p></sec>
      <fig><sec id="figure"><title>Caption</title><p>Third-party text.</p></sec></fig></sec>
      <sec id="s2"><title>Results</title><p>Corrected material.</p></sec></body></article>""")
    assert list(allowed_paragraphs(root, "PMC3192160")) == [
        ("s1", "Introduction", 1, "First sentence."), ("s1", "Introduction", 2, "Second paragraph.")]


def test_pmc_layout_preserves_original_locators_and_excludes_display_blocks():
    article = ET.fromstring("""<article><body>
        <sec><title>Introduction</title><p>Start.</p></sec>
        <sec><title>Results</title><p>Result.<disp-formula>Equation</disp-formula></p></sec>
        <sec><title>Discussion</title></sec>
        <sec><title>Methods</title><sec><title>Detail</title><p>Method.</p></sec></sec>
        </body></article>""")
    original = ET.tostring(article)
    assert list(allowed_paragraphs(article, "PMC4640618")) == [
        ("sec1", "Introduction", 1, "Start."), ("sec2", "Results", 1, "Result."),
        ("sec5", "Detail", 1, "Method."),
    ]
    assert ET.tostring(article) == original

    bell = ET.fromstring("""<article><body>
        <sec id="Sec1"><title>Introduction</title>
          <p>Observation.<fig>Caption</fig><fig>Another caption</fig></p>
          <p>Before<fig>Illustration</fig>After</p>
        </sec><sec id="Sec2"/><sec id="Sec14"/><sec id="Sec15"/>
        </body></article>""")
    assert list(allowed_paragraphs(bell, "PMC9374759")) == [
        ("Sec1", "Introduction", 1, "Observation."),
    ]


def test_modified_paper_fails_even_with_a_matching_local_receipt(tmp_path, reader_data):
    receipts = json.loads((CACHE / "access.json").read_bytes())
    first = next(row for row in receipts if row["pmcid"] == "PMC3192160")
    # Even a valid XML comment outside the extracted paragraphs changes the pinned file.
    raw = (CACHE / "PMC3192160.xml").read_bytes() + b"<!-- changed -->"
    (tmp_path / "PMC3192160.xml").write_bytes(raw)
    first.update(sha256=digest(raw), byte_count=len(raw))
    write_json(tmp_path / "access.json", receipts)
    with pytest.raises(CorpusError, match="PMC3192160 differs from the frozen XML"):
        collect(cache=tmp_path)


def test_published_passages_round_trip_to_the_cached_papers_and_detect_changes(tmp_path):
    if not all((CACHE / f"{pmcid}.xml").is_file() for pmcid in PAPERS):
        pytest.skip("The optional paper files have not been fetched")
    try:
        encoders = tokenizers()
    except FileNotFoundError:
        pytest.skip("Pinned optional tokenizers are unavailable")
    manifest, local = collect()
    assert manifest == json.loads(RECEIPT.read_bytes())
    receipts = {r["pmcid"]: r for r in json.loads((CACHE / "access.json").read_bytes())}
    paragraphs = {}
    sources = load_sources(catalog=True)
    tables = {}
    for pmcid in PAPERS:
        root, _ = verified_article(CACHE, pmcid, receipts[pmcid], sources.references)
        for section, _, pos, text in allowed_paragraphs(root, pmcid):
            paragraphs[pmcid, section, pos] = text
        slugs = {row["taxon_slug"] for row in manifest["passages"] if row["pmcid"] == pmcid}
        for slug in slugs:
            for section, _, pos, text in table_rows(root, pmcid, sources.taxa[slug]["scientificName"]):
                tables[slug, pmcid, section, pos] = text
    dataset = json.loads(MASS_DATA.read_bytes())
    for slug in sources.dossiers:
        for section, _, pos, text in published_mass_rows(dataset, sources, slug):
            tables[slug, MASS_PMCID, section, pos] = text
    for row in manifest["passages"]:
        text = local["text"][row["id"]]
        key = row["pmcid"], row["section"], row["paragraph"]
        source = paragraphs.get(key) or tables[row["taxon_slug"], *key]
        assert text == source[row["char_start"]:row["char_end"]] and digest(text.encode()) == row["content_hash"]
        for encoder in encoders:
            assert len(encoder.encode(text, add_special_tokens=False).ids) <= TOKEN_BUDGET
    long = "long quoted specimen. " * 200
    chunks = [long[a:b] for a, b in spans(long.strip(), encoders)]
    assert " ".join(chunks) == long.strip()
    path = tmp_path / f"{manifest['version']}.json"
    path.write_text(json.dumps(local))
    assert len(literature_manifest(RECEIPT, tmp_path)["records"]) == len(manifest["passages"])
    local["text"][manifest["passages"][0]["id"]] = "Unverified replacement."
    path.write_text(json.dumps(local))
    with pytest.raises(CorpusError, match="differs from the freeze"):
        literature_manifest(RECEIPT, tmp_path)
