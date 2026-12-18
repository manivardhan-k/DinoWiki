import json

import pytest

from evaluation.smoke_generator import validate_candidate

SOURCE = {"id": "real", "review_layer": "reviewed_dossier", "record_type": "claim",
          "text": "Sampled patches preserve scales.", "competing_interpretation": "Coverage is limited."}


@pytest.mark.parametrize("raw", ["{}", "not json", '{"insufficient_evidence":true,"segments":[]}'])
def test_malformed_or_insufficient_generator_output_preserves_extractive_fallback(raw):
    assert validate_candidate(raw, [SOURCE]) is None


def test_generator_smoke_accepts_only_a_retrieved_id_and_verifiable_quote():
    segment = {"evidence_id": "real", "text": "Only some regions were sampled.", "quote": "Coverage is limited."}
    def candidate():
        return json.dumps({"insufficient_evidence": False, "segments": [segment]})
    assert validate_candidate(candidate(), [SOURCE]) == [segment]
    segment["evidence_id"] = "unretrieved"
    assert validate_candidate(candidate(), [SOURCE]) is None
    segment.update(evidence_id="real", quote="The entire body was sampled.")
    assert validate_candidate(candidate(), [SOURCE]) is None
