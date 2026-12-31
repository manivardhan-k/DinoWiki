# Source review of the frozen text benchmark

On December 7, 2026, an AI reviewer checked the expected answers against the frozen records before viewing any search output. It accepted 40 of 43 draft labels, corrected two and excluded one ambiguous development question. All 22 held-out questions were included. The reviewer then graded the completeness and factual support of both systems’ outputs. The resulting scores are provisional AI judgments.

## Held-out results

| Measure | MiniLM | BGE |
| --- | ---: | ---: |
| Found an expected source in the first five hybrid results | 13/14 | 13/14 |
| Fully answered questions the records support | 10/14 | 3/14 |
| Correctly declined questions outside the evidence | 4/5 | 5/5 |
| Total acceptable Ask responses | 14/19 | 8/19 |
| Emitted answer segments supported by their citations | 21/21 | 5/5 |

The other three questions test names or aliases. The atlas name search returned the expected species in its top five for all three.

MiniLM declined two answerable questions and gave incomplete or off-target information on two others. For one unsupported question it returned related facts without explaining that the sources could not answer the question. BGE declined eleven answerable questions. Useful evidence appeared in the closest results for ten of those cases. The answer rules matter even when search finds the right sources.

## Development check

MiniLM fully answered 9 of 12 answerable questions and BGE fully answered 5 of 12. Both declined all five unsupported questions. Three additional cases tested name search.

The benchmark uses the frozen scientific evidence collection, with detailed dossiers for T. rex and Triceratops. The reader-facing menu and the 50 dinosaur question panels have a separate suite. [Reader-facing source audit](../profile-source-audit.md)

On December 8, the frozen inputs were restored from the original snapshot and checked against the original receipt. Both 88-record embedding indexes were built again. All 22 held-out cases reproduced the previous ranks and answer payloads exactly. MiniLM’s 21 quoted segments and BGE’s five matched their cited text. Both models declined all six fixed unsupported smoke questions. The separate held-out abstention scores remain those in the table. The evidence review is still provisional and AI-scored. [Frozen corpus setup](../../services/ml/evaluation/README.md)

The private run files under `services/ml/.artifacts/ai-review/text-evaluation/` contain per-question results, case judgments and the digests of the original question files, AI-reviewed labels and scoring code. Keep the held-out wording separate from future changes to ranking and answer rules. [Benchmark procedure](../../services/ml/evaluation/README.md)
