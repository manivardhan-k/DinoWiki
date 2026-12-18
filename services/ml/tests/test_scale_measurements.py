from xml.etree import ElementTree

from dinowiki_ml.paper_passages import comparative_text, paragraph_text
from dinowiki_ml.scale_measurements import flank_observations


def test_flank_comparison_keeps_values_with_each_specimen_across_chunks():
    element = ElementTree.fromstring("""
      <p>Scales over the flank occur as larger features among smaller scales.
      The feature scales are small (2–5 mm) in Minisaurus (AB 15);
      larger (&gt;50 mm) and angular in Magnisaurus (CD 712<sup><xref>17</xref></sup>; Fig. 7).</p>
    """)
    text = comparative_text(element, paragraph_text(element))
    cut = text.index("larger (>50 mm)")
    rows = [
        {"id": "left", "taxon_slug": "minisaurus-test", "char_start": 0, "char_end": cut - 1, "text": text[:cut - 1]},
        {"id": "right", "taxon_slug": "magnisaurus-test", "char_start": cut, "char_end": len(text), "text": text[cut:]},
    ]
    observed = flank_observations(rows)
    assert [(genus, accession, value["low"], value["high"], row["id"])
            for genus, accession, _, value, row in observed] == [
        ("Minisaurus", "AB 15", 2, 5, "left"),
        ("Magnisaurus", "CD 712", 50, None, "right"),
    ]
    assert flank_observations(rows[1:]) == []
