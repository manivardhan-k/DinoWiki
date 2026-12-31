"""Prerequisites for reader tests that use the real release indexes."""

import pytest

from dinowiki_ml.corpus import CATALOG_INDEX, ROOT, index_status, load_sources
from dinowiki_ml.paper_passages import literature_manifest
from dinowiki_ml.reader_facts import load_reader_facts


@pytest.fixture(scope="session")
def reader_data():
    sources = load_sources(catalog=True)
    state, _ = index_status(sources, CATALOG_INDEX)
    if state != "ready":
        pytest.fail(f"Atlas catalog is {state}. Run python -m dinowiki_ml.corpus --catalog.")
    try:
        load_reader_facts(ROOT, CATALOG_INDEX.with_name("reader-facts.json"), sources)
        literature_manifest(sources=sources)
    except (OSError, ValueError, KeyError, TypeError) as exc:
        pytest.fail(f"Missing or invalid reader data. Follow services/ml/README.md to prepare the reader. {exc}")
