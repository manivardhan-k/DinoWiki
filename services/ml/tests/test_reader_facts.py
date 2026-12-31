import json

import pytest

from dinowiki_ml.corpus import CATALOG_INDEX, ROOT, load_sources
from dinowiki_ml.reader_facts import FactsUnavailable, catalog_request, catalog_rows, load_reader_facts, normalize


EXPORT = CATALOG_INDEX.with_name("reader-facts.json")


def test_export_checks_membership_site_links_and_qualification(tmp_path):
    sources = load_sources(catalog=True)
    facts = load_reader_facts(ROOT, EXPORT, sources)
    active = [r for r in facts["records"] if not r["archived"]]
    assert len(active) == 50
    assert {row["slug"] for row in facts["records"] if row["archived"]} == sources.archived_slugs
    assert facts["places"]["america"] == "americas"
    assert facts["places"]["united states of america"] == "united states"
    assert facts["places"]["nigeria"] != facts["places"]["niger"]
    assert all({f["topic"] for f in row["facts"]} >= {"age", "diet", "group"} and row["sites"] for row in active)
    assert sum(any("americas" in s["labels"] for s in r["sites"]) for r in active) == 32
    for row in active:
        assert all(site["id"].split(":")[-1] in site["sourceUrl"] and site["sourceUrl"].startswith("https://")
                   for site in row["sites"])
    assert facts["by_slug"]["giganotosaurus-carolinii"]["disputedEpoch"]
    assert "relatives" in next(f["value"] for f in facts["by_slug"]["velociraptor-mongoliensis"]["facts"]
                               if f["topic"] == "diet")

    changed = json.loads(EXPORT.read_bytes())
    changed["records"][0]["archived"] = not changed["records"][0]["archived"]
    copy = tmp_path / "reader-facts.json"
    copy.write_text(json.dumps(changed))
    with pytest.raises(FactsUnavailable):
        load_reader_facts(ROOT, copy, sources)


def test_place_normalization_agrees_on_accent_punctuation_and_spacing():
    assert normalize(" U.S.A., Río La Leona ") == "u s a rio la leona"


def test_every_active_species_can_resolve_each_catalog_field_from_the_export():
    facts = load_reader_facts(ROOT, EXPORT, load_sources(catalog=True))
    for record in facts["records"]:
        name, slug = record["scientificName"], record["slug"]
        for topic, query in {
            "diet": f"What did {name} eat?",
            "age": f"When did {name} live?",
            "group": f"What kind of dinosaur was {name}?",
            "place": f"Where were the fossils of {name} found?",
        }.items():
            plan = catalog_request(query, facts, (slug,))
            row, = catalog_rows(plan, facts)
            assert row.slug == slug, query
            if topic == "place":
                assert row.site_ids == [site["id"] for site in record["sites"]]
            else:
                assert row.fact_ids == [fact["id"] for fact in record["facts"] if fact["topic"] == topic]
