from types import SimpleNamespace

from evaluation.compare_paper_sizes import contains, divide


class WordTokenizer:
    def encode(self, text, *, add_special_tokens):
        assert not add_special_tokens
        import re
        offsets = [m.span() for m in re.finditer(r"\S+", text)]
        return SimpleNamespace(ids=list(range(len(offsets))), offsets=offsets)


def test_child_locators_retain_absolute_offsets_and_a_split_label_cannot_match():
    text = "Horns and frills. Fossils show damage."
    parent = {"id": "passage:taxon:PMC1:s1:2:20-58", "text": text, "pmcid": "PMC1",
              "section": "s1", "paragraph": 2, "char_start": 20, "char_end": 20 + len(text)}
    first, second = divide([parent], [WordTokenizer()], 3)
    assert [row["text"] for row in (first, second)] == ["Horns and frills.", "Fossils show damage."]
    for row in (first, second):
        assert text[row["char_start"] - 20:row["char_end"] - 20] == row["text"]
        assert row["id"].endswith(f":{row['char_start']}-{row['char_end']}")
    label = {**parent, "char_start": 30, "char_end": 48}
    assert contains(parent, label)
    assert not any(contains(row, label) for row in (first, second))
    assert not contains(parent, {**label, "paragraph": 1})
    assert not contains(parent, {**label, "pmcid": "PMC2"})
