"""Public research tests use isolated SQLite files and no external network."""
from concurrent.futures import ThreadPoolExecutor
import json
from urllib.parse import parse_qs, urlparse

import pytest
from fastapi.testclient import TestClient

from dinowiki_ml import embeddings, research, research_sources as sources
from dinowiki_ml.main import create_app
from dinowiki_ml.research_sources import Findings, Passage


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("DINOWIKI_RESEARCH_DB", str(tmp_path / "public.sqlite3"))
    monkeypatch.setattr(sources, "read", lambda url: pytest.fail("unexpected request " + url))
    def offline(*args):
        raise OSError("no encoder installed")
    monkeypatch.setattr(embeddings, "get_encoder", offline)
    with TestClient(create_app(catalog=True)) as client:
        yield client


def field(kind, text):
    return Passage(kind, text, "Natural History Museum, London",
                   sources.NHM + "irritator.html", "Dino Directory · Irritator")


def ask(client, text, **options):
    response = client.post("/research/ask", json={"query": text, **options})
    assert response.status_code == 200
    return response.json()


def create(client, name="Irritator"):
    return client.post("/research/pages", json={"name": name, "confirmed": True}).json()


def test_index_first_no_page_before_consent_and_cache_survives_restart(client, monkeypatch):
    requests = []
    def collect(name, keywords, **options):
        requests.append((name, keywords))
        return Findings([field("Diet", "carnivorous"), field("Group", "large theropod"),
                         field("Length", "About 6.5 m")], True)
    monkeypatch.setattr(research, "collect", collect)
    first = ask(client, "What did Irritator eat?")
    assert first["evidence"]["body"] == "carnivorous" and not first["cached"]
    assert first["can_create"] and not first["page"]
    assert client.get("/research/pages").json() == []
    assert ask(client, "How long was irritator?")["cached"]
    assert create(client) == {"status": "saved", "slug": "irritator"}
    assert create(client, "IRRITATOR")["slug"] == "irritator"
    with TestClient(create_app(catalog=True)) as other:
        assert len(other.get("/research/pages").json()) == 1
        page = other.get("/research/pages/irritator").json()
        assert len(page["facts"]) == 3 and "model" not in page
        assert ask(other, "What was Irritator's diet?")["page"] == "irritator"
    assert len(requests) == 1 and requests[0][0] == "Irritator"


def test_concurrent_confirmations_do_not_duplicate_research(client, monkeypatch):
    calls = []
    def collect(*args, **kwargs):
        calls.append(1)
        return Findings([field("Diet", "carnivorous"), field("Group", "large theropod")], True)
    monkeypatch.setattr(research, "collect", collect)
    with ThreadPoolExecutor(3) as pool:
        results = list(pool.map(lambda _: create(client), range(3)))
    assert all(item["status"] == "saved" for item in results)
    assert calls == [1]


def test_no_external_call_for_missing_consent_invalid_names_or_existing_taxa(client):
    for payload in ({"name": "Irritator"}, {"name": "Irritator", "confirmed": False},
                    {"name": "Irritator", "confirmed": "true"}, {"name": "http://host/path", "confirmed": True}):
        assert client.post("/research/pages", json=payload).status_code == 422
    assert create(client, "Triceratops") == {"status": "atlas", "slug": "triceratops-horridus"}
    assert client.get("/research/pages/unknown").status_code == 404
    assert ask(client, "How old was it?")["status"] == "clarify"
    assert ask(client, "T. rex speed", subject="allosaurus-fragilis")["status"] == "clarify"
    assert ask(client, "Send to me@example.com")["status"] == "clarify"


def test_unconfirmed_taxon_cannot_be_created_from_a_wiki_or_paper_hit(client, monkeypatch):
    monkeypatch.setattr(sources, "encyclopedia", lambda _: [field("Overview", "A tempting excerpt.")])
    monkeypatch.setattr(sources, "papers", lambda *_: [])
    monkeypatch.setattr(sources, "museum", lambda _: [])
    def taxonomy(url):
        if "all_parents" in url:
            return json.dumps({"records": [{"taxon_name": "Pterosauria"}]})
        return json.dumps({"records": [dict(taxon_name="Quetzalcoatlus", accepted_name="Quetzalcoatlus",
                                            taxon_rank="genus", is_extant="extinct", taxon_no="12")]})
    monkeypatch.setattr(sources, "read", taxonomy)
    assert create(client, "Quetzalcoatlus")["status"] == "no_match"
    assert client.get("/research/pages").json() == []


def test_live_parse_and_index_uses_identified_sources_and_topic_terms(client, monkeypatch):
    urls = []
    def read(url):
        urls.append(url)
        if url.startswith(sources.NHM):
            return """<script>Weight: 95 kg</script><div>Explore dinosaurs by:</div><h1>Irritator</h1>
                <p>Type of dinosaur:</p><p>large theropod</p><p>Diet:</p><p>carnivorous</p>
                <p>Length:</p><p>6.5</p><span>m</span><h2>Taxonomic details</h2>
                <span>Taxonomy:</span>Dinosauria, Saurischia<span>Type species:</span>challengeri"""
        if url.startswith(sources.OCCURRENCES):
            return json.dumps({"records": [
                {"accepted_name": "Irritator challengeri", "formation": "Romualdo", "state": "Ceará", "occurrence_no": 294055},
                {"accepted_name": "Irritator challengeri", "formation": "Romualdo", "state": "Ceará", "occurrence_no": 294056},
                {"accepted_name": "Different genus", "formation": "Wrong", "occurrence_no": 23},
            ]})
        if url.startswith(sources.PBDB):
            return '{"records": []}'
        if url.startswith(sources.WIKI):
            return json.dumps({"query": {"pages": [dict(title="Irritator", ns=0, lastrevid=123,
                extract="Irritator was a dinosaur known from Brazil. Its skull is well preserved.")]}})
        assert url.startswith(sources.PMC)
        return json.dumps({"resultList": {"result": [
            {"license": "cc by", "pmcid": "PMC102", "title": "Irritator (Theropoda)",
             "abstractText": "<p>The skull of Irritator shows adaptations for piscivory.</p>"},
            {"license": "all rights reserved", "pmcid": "PMC999", "title": "Irritator",
             "abstractText": "Irritator had an extremely long purple tail."},
        ]}})
    monkeypatch.setattr(sources, "read", read)
    data = ask(client, "Did Irritator show adaptations for piscivory?")
    assert data["evidence"]["url"].endswith("/PMC102/") and "<p>" not in data["evidence"]["body"]
    assert all("Did Irritator" not in str(parse_qs(urlparse(url).query)) for url in urls)
    assert create(client)["status"] == "saved"
    page = client.get("/research/pages/irritator").json()
    assert {row["kind"] for row in page["facts"]} == {"Diet", "Group", "Length", "Overview"}
    assert page["studies"][0]["url"].endswith("/PMC102/")
    assert [r["body"] for r in page["sites"]] == ["Romualdo, Ceará"]
    assert "id=294055" in page["sites"][0]["url"]
    assert ask(client, "How long was Irritator?")["evidence"]["body"] == "About 6.5 m"
    assert ask(client, "Did Irritator have a purple tail?")["status"] == "no_match"


def test_unavailable_is_distinct_and_retryable(client, monkeypatch):
    def offline(*_):
        raise OSError("offline")
    monkeypatch.setattr(sources, "read", offline)
    assert ask(client, "Did Irritator swim?")["status"] == "unavailable"
    assert create(client)["status"] == "unavailable"
    assert not client.get("/research/pages").json()


def test_specificity_and_consistency_with_conflicting_or_inapplicable_numbers(client, monkeypatch):
    rows = [
        field("Excerpt", "Its neural spine was 58 cm (1 ft 11 in) long."),
        field("Excerpt", "One proposal put top running speed at 50 km/h."),
        field("Excerpt", "A review found the most likely top speed was 25 to 29 km/h."),
        field("Excerpt", "The preferred walking speed was 4.6 km/h."),
        field("Weight", "About 1 tonne"),
    ]
    monkeypatch.setattr(research, "collect", lambda *args, **opts: Findings(rows, True))
    for query in ("How fast could Irritator run?", "What was Irritator's top speed?", "How fast was Irritator"):
        assert ask(client, query)["evidence"]["body"] == rows[2].body
    assert ask(client, "How much did an Irritator egg weigh?")["status"] == "no_match"
    assert ask(client, "How long was Irritator?")["status"] == "no_match"
    assert ask(client, "How much did Irritator weigh?")["evidence"]["kind"] == "Weight"


def test_notes_require_a_saved_record_and_enrich_the_existing_page_offline(client, monkeypatch):
    assert client.get("/research/pages/irritator").status_code == 404
    monkeypatch.setattr(research, "collect", lambda *a, **k: Findings([
        field("Group", "large theropod"), field("Length", "About 6.5 m")], True))
    assert create(client)["status"] == "saved"
    monkeypatch.setattr(research, "collect", lambda *a, **k: pytest.fail("unexpected fetch on read"))
    with TestClient(create_app(catalog=True)) as restarted:
        old = restarted.get("/research/pages").json()
        record = restarted.get("/research/pages/irritator").json()
        assert restarted.get("/research/pages").json() == old
        assert restarted.get("/research/pages/irritator-challengeri").status_code == 404
    sections = record["sections"]
    assert set(sections) == {"overview", "measurements", "setting", "fossils", "anatomy", "behavior",
                             "discovery", "uncertainty"}
    assert "SMNS 58022" in sections["fossils"][0]["body"]
    assert "uncertain" in sections["uncertainty"][0]["body"]
    assert all(not item["excerpt"] and item["references"] for rows in sections.values() for item in rows)
    assert len({source["url"] for rows in sections.values() for item in rows for source in item["references"]}) >= 5
    assert "model" not in record and "assets" not in record


def test_generic_sections_use_standalone_evidence_and_do_not_mix_up_animals(client, monkeypatch):
    rows = [
        field("Group", "sauropod"), field("Diet", "herbivore"),
        field("Excerpt", "Bajadasaurus is known from a single fossil specimen with much of its skull preserved."),
        field("Excerpt", "Bajadasaurus had two rows of long spines along its neck."),
        field("Excerpt", "Bajadasaurus had two rows of long spines along its neck."),
        field("Excerpt", "The function of the neck spines of Bajadasaurus remains uncertain."),
        field("Excerpt", "Bajadasaurus was formally described by Gallina and colleagues in 2019."),
        field("Excerpt", "The rocks in the Bajada Colorada Formation were deposited by rivers."),
        field("Excerpt", "Amargasaurus had neck spines that resembled those of Bajadasaurus."),
        field("Excerpt", "Bajadasaurus had a spine that was 58 cm long."),
    ]
    monkeypatch.setattr(research, "collect", lambda *a, **k: Findings(rows, True))
    assert create(client, "Bajadasaurus")["status"] == "saved"
    data = client.get("/research/pages/bajadasaurus").json()["sections"]
    assert {"anatomy", "discovery", "uncertainty", "fossils", "setting"} <= set(data)
    assert "measurements" not in data
    used = []
    for matches in data.values():
        for item in matches:
            assert item["excerpt"] and item["references"][0]["url"] == rows[0].url
            assert item["body"] in [r.body for r in rows]
            assert "Amargasaurus" not in item["body"]
            used.append(item["body"])
    assert len(used) == len(set(used)) and rows[3].body in used


def test_article_disambiguation_and_paper_scope(client, monkeypatch):
    def read(url):
        if url.startswith(sources.PMC):
            return json.dumps({"resultList": {"result": [
                {"license": "cc by", "pmcid": "PMC991", "title": "Dilong preparations",
                 "abstractText": "The properties of Dilong extracts remain uncertain."},
            ]}})
        key = parse_qs(urlparse(url).query)["titles"][0]
        title, text = ("Dilong", "Dilong may refer to a dragon or a dinosaur.") if key == "Dilong" else (
            "Dilong paradoxus", "Dilong is a genus of small tyrannosauroid dinosaurs.\n\n== Description ==\n"
            "Dilong had a long tail and a lightly built skull.\n\n== References ==\n"
            "No part of the bibliography should appear as evidence.")
        return json.dumps({"query": {"pages": [dict(title=title, ns=0, lastrevid=44, extract=text)]}})
    monkeypatch.setattr(sources, "read", read)
    article = sources.encyclopedia("Dilong")
    assert [row.kind for row in article] == ["Overview", "Excerpt"]
    assert article[1].source.endswith(" · Description")
    assert not sources.papers("Dilong", ())
    monkeypatch.setattr(research, "collect", lambda *a, **k: Findings([
        Passage("Classification", "Dilong is an extinct dinosaur genus in the family NO_FAMILY_SPECIFIED.",
                "Paleobiology Database", "https://paleobiodb.org/classic/basicTaxonInfo?taxon_no=45", "Taxonomic record"),
        *article, Passage(
            "Study", "The properties of Dilong extracts remain uncertain.", "Dilong preparations",
            "https://pmc.ncbi.nlm.nih.gov/articles/PMC991/", "Unrelated authors")], True))
    assert create(client, "Dilong")["status"] == "saved"
    record = client.get("/research/pages/dilong").json()
    assert not record["studies"]
    assert set(record["sections"]) == {"anatomy"}
    assert record["facts"][0]["body"] == "Dilong is an extinct dinosaur genus."


def test_multiple_museum_countries_are_preserved_and_a_conflicting_period_is_not_repeated(client, monkeypatch):
    monkeypatch.setattr(sources, "read", lambda _: """
        <p>Explore dinosaurs by:</p><p>Torvosaurus</p><p>Type of dinosaur:</p><p>theropod</p>
        <p>When it lived:</p>Mid Jurassic<dt>Found in:</dt>
        <a href="/discover/dino-directory/country/germany/gallery.html">Germany</a>,
        <a href="/discover/dino-directory/country/portugal/gallery.html">Portugal</a>
        <h2>Taxonomic details</h2><p>Taxonomy:</p><p>Dinosauria</p>""")
    info = sources.museum("Torvosaurus")
    assert next(r.body for r in info if r.kind == "Found in") == "Germany, Portugal"
    monkeypatch.setattr(research, "collect", lambda *a, **k: Findings([
        *info, field("Overview", "Torvosaurus lived in the Late Jurassic."),
        field("First fossil interval", "Kimmeridgian")], True))
    assert create(client, "Torvosaurus")["status"] == "saved"
    record = client.get("/research/pages/torvosaurus").json()
    assert "Period" not in {row["kind"] for row in record["facts"]}
    assert "First fossil interval" in {row["kind"] for row in record["facts"]}
