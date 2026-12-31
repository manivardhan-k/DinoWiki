# What changed when the evidence changed?

[Overview](../README.md) · [Architecture](architecture.md) · [Reproduction guide](local-release.md)

DinoWiki began with two detailed dossiers and a name index. It grew into a 50-species atlas with a separate research service. The hardest problem was deciding when a retrieved passage actually answers a question. A search can rank the right article first and still give a misleading answer.

**How to read the numbers.** A retrieval hit means an expected record appeared in the first five results. A complete answer must also satisfy the answer rubric. A mixed answer earns credit for keeping supported parts and identifying the gap. A correct decline means the benchmark lacked support. Each study used its own snapshot and prompts. Scores below are kept with their denominators. None is an independent estimate of paleontological accuracy.

## 1. Searching short records

The [original experiment](benchmarks/tier1-development.md) used 88 units and 21 development queries. There were 13 answerable science questions, three name lookups and five unsupported questions. Nine science prompts concerned T. rex and four concerned Triceratops.

| Retrieval | Science hit in top five | Mean reciprocal rank at 10 across 16 positive queries |
| --- | ---: | ---: |
| BM25 | 8/13 | 0.625 |
| MiniLM cosine | 10/13 | 0.790 |
| MiniLM + BM25 | 10/13 | 0.768 |
| BGE cosine | 13/13 | 0.938 |
| BGE + BM25 | 11/13 | 0.786 |

BGE cosine won this small ranking test. Combining rankings could demote a good semantic match. The [paired analysis](benchmarks/tier1-development.md#paired-development-comparisons) groups related questions because paraphrases are correlated.

- **Fusion weights.** With reciprocal rank fusion constants 10, 60 and 100, MiniLM scored 11, 10 and 10 hits out of 13. BGE scored 12, 11 and 11. The app kept 60. The one-query gain was measured on the development set. [Ranks](benchmarks/development-rank-fusion.json)
- **More searchable text.** Adding 48 PBDB descriptions to the 88 units moved MiniLM hybrid from 10/13 to 11/13. The 136-unit result predates the current 669-unit catalog and separate supplement. [Scope comparison](benchmarks/development-discovery-scope.json)
- **Literal specimen IDs.** On 48 catalog fields BM25 ranked the expected record first 48 times. MiniLM cosine did so 3 times and hybrid 31 times. With a question wrapped around the ID, hybrid scored 27/48. Giving unique eligible IDs priority produced 48/48 first-place hits for each form. Partial and ambiguous IDs retain normal ranking. [Before](benchmarks/pbdb-specimen-lookup.json) · [After](benchmarks/pbdb-specimen-lookup-after.json)
- **Speed and memory.** On an Apple M2 Pro, 32 warm hybrid requests per encoder had medians of 7.88 ms for MiniLM and 13.59 ms for BGE. Peak process memory was 366 and 559 MiB respectively. Cold first requests took 270 and 394 ms at the median. Encoding all 88 units took 665 and 1,317 ms. These measure a small local index, excluding browser rendering and public research. [Timings](benchmarks/tier1-performance.md)

## 2. Knowing when to answer

The initial topic check was so strict that MiniLM cited an expected record for just 1/13 answerable questions. [Removing it](benchmarks/development-without-topic-gate.json) raised that to 10/13, but the system also answered 2/5 unsupported questions. [Calibrating it](benchmarks/tier1-answer-calibration.md) retained 10/13 and answered 0/5 unsupported questions. Calibrated BGE reached 5/13 and 0/5.

An AI reviewer assessed the original 43 labels before inspecting rankings, corrected two and excluded one ambiguous development item. The 22 held-out cases comprised 14 answerable, five unsupported and three name queries.

| Held-out measure | MiniLM | BGE |
| --- | ---: | ---: |
| Found an expected record in the first five | 13/14 | 13/14 |
| Fully answered | 10/14 | 3/14 |
| Correctly declined | 4/5 | 5/5 |
| Acceptable responses, excluding names | 14/19 | 8/19 |

BGE declined eleven answerable questions. Ten already had useful evidence near the top. This is why MiniLM remains a reasonable default despite the development ranking result. These are [provisional AI judgments](benchmarks/ai-reviewed-text.md). The [review worksheet](../services/ml/evaluation/README.md) supports independent review.

## 3. Papers and measurement scope

**Chunk boundaries.** With eight provisionally labeled spans in four papers, both hybrid encoders found the complete span in the first five results for 4/8 questions at 180 tokens and 2/8 at 90. Shorter passages split two required spans, including a caveat about combat. BM25 first-place hits improved from 1/8 to 2/8. The paper index kept the larger limit. [Design and results](benchmarks/paper-chunk-size.md)

**Coverage.** The first paper experiment admitted 75 passages from five papers. Later work indexed selected measurements, growth evidence and skin preservation. The museum reader has 624 entries. The [source audit](ml-paper-access.md) records corrections and excluded material. References alone were insufficient because only indexed values and passages could be selected.

**Conflicting lengths.** Early general T. rex queries surfaced 11–12 m from a study sample. Asking about an adult yielded a different range. The reader now gives an eligible profile estimate priority for general questions and selects the study or specimen when named. A limb measurement cannot substitute for body length. [Two browser examples](../README.md#one-question-two-scopes)

**Missing estimates.** Two runs used the same 11 prompt forms per active species. Twenty missing values across 16 species traced to coverage gaps. The source review added indexed estimates from museum entries, papers and datasets. [All 20 values and sources](benchmarks/measurement-gaps.md)

| Topic | Original complete | Frozen edition complete | Pairs with identical outcome and evidence blocks |
| --- | ---: | ---: | ---: |
| Diet | 50/50 | 50/50 | 50/50 |
| Period | 50/50 | 50/50 | 50/50 |
| Fossil sites | 50/50 | 50/50 | 50/50 |
| Body length | 43/50 | 50/50 | 50/50 |
| Body mass | 37/50 | 50/50 | 50/50 |
| Appearance summary | 50/50 | 50/50 | One wording |

The [freeze replay](benchmarks/profile-coverage.json) called the extract endpoint 550 times. The [checker](benchmarks/profile-coverage.py) compares the subject, returned field or site IDs, summary text, or measurement and quoted evidence as applicable. All 550 checks passed. The 250 pairs also agreed. Two identical abstentions can pass the pairing check, so completeness is reported separately. These templated prompts do not evaluate arbitrary conversation, public retrieval or the reliability of the underlying estimates.

## 4. Generation, verification and the browser reader

- **Qwen3 4B.** An [early smoke test](benchmarks/generator-smoke.json) accepted one of three drafts. Even that draft misspelled a name and lost a competing interpretation. A later [controlled comparison](benchmarks/generation-comparison.md) held model settings fixed. Without records, Qwen filled citation fields on 4/4 prompts despite receiving no source IDs. With evidence, the gate skipped one unsupported prompt, two drafts passed mechanical checks and one used an unresolved ID. Extractive Ask returned 5/5 valid quotation and source pairs across three answers and abstained once.
- **Checking prose.** A genuine quote could accompany a reversed claim. An early verifier accepted reversed negation. The revised replay blocked 5/5 false controls and displayed 2/3 supported drafts. In the initial full browser comparison, zero generated claims reached users. That run cannot measure the factual precision of generated claims.
- **Splitting questions.** In the first 100-question comparison the original reader preserved 0/20 mixed answers. Extract mode preserved 20/20. Median browser time rose from 54 ms to 3,078 ms. Later work skipped unnecessary planning, improved source matching and handled independent clauses separately.
- **Everyday wording.** In a later 150-question replay, the original, extract and checked-prose variants gave useful answers to 16/50, 34/50 and 34/50 everyday prompts. Their p95 latencies were 823, 1,481 and 6,268 ms. Checked prose added latency with no gain on this measure. Extract mode shipped.
- **Simplification.** Before and after a backend refactor, 532/532 paired browser outputs and 495/495 paired API responses matched. Later wording and source changes improved repeated prompts more reliably than new ones. The project consolidated the menu on the versioned reader.

The [full reader log](benchmarks/reader-v2.md) keeps the intermediate runs, transfer probes, corrections and examples. The [December 16 capture](../services/ml/evaluation/reader-capture.jsonl) can be rescored offline. The checkpoint replay reproduced the following results.

| Set | Fully answered | Useful mixed | Correct declines |
| --- | ---: | ---: | ---: |
| 100 fixed questions | 54/60 | 20/20 | 20/20 |
| 16 fresh questions | 4/6 | 3/5 | 5/5 |

The scorer checks specific terms, citations and gaps, so valid paraphrases can fail. The fresh set exposed missed horn counts, a specimen-specific length and a redundant gap after a correct quarry name. The team that developed the reader also assessed the prompts. The capture predates the public research fallback.

## 5. Public lookup and saved profiles

An early saved page exposed little more than structured facts and a study title even when the cache contained useful paragraphs. Moving section assembly to read time made existing records richer without asking the user to research the animal again. Heading-aware selection, identity checks and scope filters reduced unrelated matches, including a non-dinosaur meaning of Dilong.

The layout check covered Alioramus, Austroraptor, Bajadasaurus, Dilong, Irritator, Majungasaurus, Torvosaurus and Yinlong at widths from 320 to 1,350 pixels. The pages had seven to nine headings including references. No page requested a 3D model or wrote new data during viewing. Irritator had eight substantive sections and six sources, including individually written notes. It is the editorial example.

**Known failure.** A saved Carcharodontosaurus profile placed an excerpt about past taxonomic classification under diet and behavior. A matching word like “carnivorous” can occur in an unrelated sentence. A citation makes the error inspectable. Topic selection, source quality and scientific agreement still require review. No held-out score covers this public path.

## 6. Interface, 3D and visual search

The design moved from dense gallery concepts to a light museum layout with green accents, persistent access to Ask and a research index. Repeated question panels gave way to direct references. This was an iterative design review without a controlled usability study.

| Approach | Observation | Decision |
| --- | --- | --- |
| Museum scans, partial bones and casts | A jaw can be valuable evidence but cannot show a whole animal. An early Allosaurus illustration even showed an extra pair of limbs. | Keep fossil evidence in the record. Require a full-body life illustration before offering an interactive model. |
| Full CC0 coverage | The 50-life-model trial used 44 distinct source assets. Adaptations from related genera, shortened silhouettes and toy-like proportions weakened the comparison. | Drop the coverage target. Narrower camera angles and side views reduce foreshortening but cannot repair a bad mesh. |
| Curated mixed licenses | An 18-model shortlist grew to 25 after seven candidates passed further checks. The review included opening angles, limbs, detached geometry, license records and thumbnails. | Ship 19 credited CC BY models and six CC0 models. The other 25 species have evidence alone. No casts, fragments or skeleton-only viewers. |
| Point clouds | Mesh vertices expose silhouette and density independent of texture. | Reuse the loaded mesh. All 25 interactive profiles loaded, rotated and switched modes in Chromium. |

A separate [OpenCLIP experiment](benchmarks/visual-diagnostics.md) used 18 rendered views of three earlier models. Four of five targeted queries ranked the right model first and all five found a view in the top five. A named Hatcher query preferred a life illustration. Six correlated views per model and a tiny candidate pool limit interpretation. The [visual index](ml-visual-corpus.md) is absent from this edition. Blender and Tripo pilot scripts remain separate from browser rendering.

[Development notebook](ml-progress.md) · [Evaluation tools and frozen splits](../services/ml/evaluation/README.md) · [Asset policy](asset-provenance.md)
