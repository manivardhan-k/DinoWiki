from evaluation.score_reader import grade, replay


def test_missing_later_fact_and_wrong_value_fail_even_with_links():
    case = {"id": "F075", "lane": "partial", "term": ["Trossingen", "Gruhalde"], "urls": ["/site"], "gap": "mass"}
    answer = {"text": "Trossingen. I couldn’t find a source in DinoWiki that answers this part. “mass of Gruhalde”",
              "links": ["/site"]}
    checks = grade(case, answer)
    assert checks["gap"] and checks["fact Trossingen"] and not checks["fact Gruhalde"]
    assert not all(grade({"id": "M003", "lane": "complete"},
                         {"text": "Juvenile Fabian 120 cm", "links": ["/taxa/plateosaurus-trossingensis#measurements"]}).values())


def test_a_gap_is_required_only_for_the_unsupported_clause():
    gap = "I couldn’t find a source in DinoWiki that answers this part. “what color was the claw”"
    site = {"text": "Utahraptor, Gaston Quarry, Utah, USA", "links": ["https://paleobiodb.org/data1.2/occs/single.json?id=284147"]}
    partial = {"id": "M007", "lane": "mixed"}
    assert not all(grade(partial, site).values())
    site["text"] += " " + gap
    assert all(grade(partial, site).values())
    assert not all(grade({"id": "M001", "lane": "complete"}, site).values())
    site["text"] += " " + gap
    assert not all(grade(partial, site).values())


def test_refusal_must_not_contain_an_answer():
    case = {"id": "M016", "lane": "unsupported", "query": "what color was the claw?"}
    answer = {"links": [], "text": "I couldn’t find a source in DinoWiki that answers this part. “what color was the claw”"}
    assert all(grade(case, answer).values())
    answer["text"] += " It was red."
    assert not all(grade(case, answer).values())


def test_frozen_scores():
    import json
    from evaluation.score_reader import RESULT
    assert replay() == json.loads(RESULT.read_text())
