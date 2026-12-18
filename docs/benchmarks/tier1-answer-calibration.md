# Ask DinoWiki · development calibration

The default MiniLM service cited an expected source for 10 of 13 answerable development questions, up from one under the original gate. It abstained on all five unsupported or ambiguous development questions. All 21 development questions had frozen AI-authored judgments. The three name lookups were excluded from this Ask experiment. The 22 held-out questions await human review. [Prior development benchmark](tier1-development.md)

| Local encoder and gate | Answered among 13 answerable | Cited a labeled target | Answered among five unsupported | Correct abstentions / all abstentions |
|---|---:|---:|---:|---:|
| MiniLM, original | 1/13 | 1/13 | 0/5 | 5/17 |
| MiniLM, calibrated | 10/13 | 10/13 | 0/5 | 5/8 |
| BGE, original | 2/13 | 1/13 | 1/5 | 4/15 |
| BGE, calibrated | 5/13 | 5/13 | 0/5 | 5/13 |

The 16 returned MiniLM segments and nine BGE segments all passed the quote and citation validator. A source-locator match credits retrieval of a labeled target. Independent assessment of each answer’s scientific support and completeness remains pending. MiniLM abstained on the development questions about where T. rex remains were found, who originally described the species, and what its short arms imply about their strength.

## Selecting evidence

### Who the development questions cover

The 21 questions represent 13 frozen groups of related questions. Nine of the 13 answerable questions concern T. rex and four concern Triceratops. The other labeled taxa enter through name lookup or insufficient-evidence questions. The grouped bootstrap in the retrieval report uses the nine groups with positive retrieval targets. [Retrieval comparison](tier1-development.md)

| Labeled subject | Questions | Split groups | Answerable | Name lookup | Insufficient evidence |
| --- | ---: | ---: | ---: | ---: | ---: |
| Tyrannosaurus rex | 11 | 5 | 9 | 1 | 1 |
| Triceratops horridus | 4 | 3 | 4 | 0 | 0 |
| Ankylosaurus magniventris | 2 | 1 | 0 | 1 | 1 |
| Edmontosaurus annectens | 1 | 1 | 0 | 1 | 0 |
| Spinosaurus aegyptiacus | 1 | 1 | 0 | 0 | 1 |
| Velociraptor mongoliensis | 1 | 1 | 0 | 0 | 1 |
| Unspecified subject | 1 | 1 | 0 | 0 | 1 |

### How the answer gate works

Ask identifies names, aliases and genera in the local index. Family names from the reviewed classifications constrain which dossiers may provide examples. The browser identifies the source taxon above the quoted answer. A question such as “How long did it live?” now abstains when it lacks an identifiable subject. A question about an index-only taxon returns its own index entry as the closest available record.

After identifying the subject, Ask searches for the remaining topic words. Within the eligible reviewed records it takes the top five hybrid hits, ranks those by topic cosine when an encoder is available and selects at most one supporting record. The statement and its competing interpretation travel together. The gate uses overlap with the topic words, the record's cosine above the median for the eligible records, and its distance from the closest competitor. Keyword-only operation requires overlap with at least two thirds of the topic words.

We compared prominence thresholds of 0.10, 0.15 and 0.20 with and without a minimum separation of 0.03 for weak lexical matches. At 0.10, requiring separation removed a neck-muscle answer to a forelimb question with MiniLM and a mass answer to a length question with BGE, while retaining the labeled answers. The selected pair was 0.10 and 0.03 for both models. Thresholds were selected using these same development questions. [Full calibration counts and per-query outcomes](tier1-answer-calibration.json)

On the public smoke cases, MiniLM returned the expected source for all three answerable questions. BGE returned it for two and abstained on horn combat. Both models abstained on all six fixed negatives and returned closest evidence. With the topic check bypassed and the new subject handling intact, each encoder answered one of five unsupported development questions. MiniLM cited an expected source on 11/13 answerable questions in that comparison and BGE on 9/13.

## Reproduce

Under `services/ml`, provision and build both encoders as described in the service README. Run `uv run --locked python -m evaluation.calibrate_answers` to compare all twelve model/threshold combinations. Run `python -m evaluation.run_development`, `python -m evaluation.compare_gate` and `python -m evaluation.run_smoke` in the same environment for the API results, bypass comparison and public regressions. Raw receipts are written under `.artifacts/`. The separate [performance benchmark](tier1-performance.md) records the service revision it timed.
