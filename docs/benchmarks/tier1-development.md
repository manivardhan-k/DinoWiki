# Tier 1 development results · December 5, 2026

This baseline predates the updated Ask gate. [Current answer calibration](tier1-answer-calibration.md)

In the baseline, the encoder could find a relevant claim that the answer gate subsequently discarded. MiniLM hybrid returned a labeled source in the top five for 10 of 13 scientific questions. The default extractive answer path cited an expected source for one of the 13. These are provisional development results from 21 AI-authored questions and judgments. Independent human adjudication is pending. The 22 held-out questions were sealed throughout this experiment.

## Retrieval

The service searched the same 88 records for each method. Sixteen development questions had positive targets, including 13 scientific questions and three name lookups. Five unsupported or ambiguous questions contributed only to the Ask evaluation.

| Method | Scientific queries with a top-five hit | All positive queries with a top-five hit | Macro recall@5 | MRR@10 |
|---|---:|---:|---:|---:|
| BM25 | 8/13 | 11/16 | 0.656 | 0.625 |
| MiniLM cosine | 10/13 | 13/16 | 0.813 | 0.790 |
| MiniLM + BM25 | 10/13 | 13/16 | 0.813 | 0.768 |
| BGE cosine | 13/13 | 16/16 | 1.000 | 0.938 |
| BGE + BM25 | 11/13 | 14/16 | 0.875 | 0.786 |

Both metrics in the last two columns average over the 16 positive queries. A hit means at least one judged source was found. Recall counts the fraction of distinct target locators covered for each query. For a query with two alternative targets, one matching source gives a hit and 0.5 recall. Each locality is searchable separately, and repeated matches under one judged locality-list pointer count once. Identifying a target locator does not establish completeness of a scientific answer.

The existing TypeScript name search placed the intended taxon first for all three applicable queries. Each service method also placed it first for those three. BGE cosine's paired difference in MRR@10 versus BM25 was +0.313. A bootstrap using 2,000 draws over nine development target groups yielded a 95% interval of +0.179 to +0.478. The two available dossiers and unreviewed labels limit what that interval can establish.

## Paired development comparisons

On December 6, each method searched the same 88 records for the same 16 questions with a positive target. A win, tie or loss is counted once per question relative to BM25. Recall@5 measures the fraction of targets retrieved in the first five. RR@10 is the reciprocal rank of the first target in the first ten. The interval for the mean difference uses 2,000 bootstrap draws with seed 42, resampling all questions in each of the nine split groups together. The judgments remain provisional.

| Method | Metric | Queries | Groups | Wins | Ties | Losses | Mean difference | 95% interval |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| MiniLM cosine | Recall@5 | 16 | 9 | 5 | 9 | 2 | 0.1562 | 0.031 to 0.308 |
| MiniLM cosine | RR@10 | 16 | 9 | 6 | 8 | 2 | 0.1652 | 0.000 to 0.375 |
| MiniLM + BM25 | Recall@5 | 16 | 9 | 4 | 11 | 1 | 0.1562 | 0.031 to 0.308 |
| MiniLM + BM25 | RR@10 | 16 | 9 | 5 | 9 | 2 | 0.1432 | 0.059 to 0.247 |
| BGE cosine | Recall@5 | 16 | 9 | 6 | 10 | 0 | 0.3438 | 0.182 to 0.500 |
| BGE cosine | RR@10 | 16 | 9 | 8 | 8 | 0 | 0.3125 | 0.179 to 0.478 |
| BGE + BM25 | Recall@5 | 16 | 9 | 4 | 12 | 0 | 0.2188 | 0.077 to 0.333 |
| BGE + BM25 | RR@10 | 16 | 9 | 7 | 9 | 0 | 0.1615 | 0.053 to 0.226 |

The two MiniLM configurations gained the same mean Recall@5 over BM25. Cosine search improved five questions and lost two. Hybrid search improved four and lost one. All three name lookups tied across all five methods. The two dossier taxa and nine positive-target groups limit how far these comparisons generalize.

Each cell below gives the difference from BM25 for Recall@5 followed by RR@10. For example, on `q030` the discovery field ranked second under BM25, outside the first ten under MiniLM cosine and first under BGE cosine. This question contributes one recall loss for MiniLM and a recall tie for BGE, even though BGE improved the reciprocal rank by 0.5.

| Development query | MiniLM cosine | MiniLM + BM25 | BGE cosine | BGE + BM25 |
| --- | ---: | ---: | ---: | ---: |
| q001 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |
| q003 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |
| q090 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |
| q019 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |
| q020 | +1.000 / +0.833 | +1.000 / +0.833 | +1.000 / +0.333 | +1.000 / +0.167 |
| q021 | +1.000 / +1.000 | 0 / +0.125 | +1.000 / +0.500 | 0 / +0.125 |
| q022 | 0 / +0.500 | 0 / +0.500 | 0 / +0.500 | 0 / +0.500 |
| q027 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |
| q028 | +1.000 / +0.833 | +1.000 / +0.833 | +1.000 / +0.833 | +1.000 / +0.833 |
| q029 | +0.500 / 0 | +0.500 / 0 | +0.500 / 0 | +0.500 / 0 |
| q030 | -1.000 / -0.500 | -1.000 / -0.333 | 0 / +0.500 | 0 / +0.500 |
| q034 | +1.000 / +0.833 | +1.000 / +0.833 | +1.000 / +0.833 | +1.000 / +0.333 |
| q035 | -1.000 / -1.000 | 0 / -0.500 | 0 / 0 | 0 / 0 |
| q036 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |
| q041 | 0 / +0.143 | 0 / 0 | +1.000 / +1.000 | 0 / +0.125 |
| q085 | 0 / 0 | 0 / 0 | 0 / +0.500 | 0 / 0 |

## Comparing rank-fusion constants

On December 6, we compared constants of 10, 60 and 100 for reciprocal rank fusion. Each encoder contributed one semantic ranking and used the same BM25 ranking, 88 records and frozen development questions. A smaller constant gives the first few positions in each list more influence. The native service supplied the reference run at 60. Two independent Python processes reproduced the comparison. The 16 positive-target questions span nine groups. Thirteen are scientific questions and three are name lookups.

| Encoder | Constant | Scientific questions with a top-five hit | Mean Recall@5 on 16 | MRR@10 on 16 |
| --- | ---: | ---: | ---: | ---: |
| MiniLM | 10 | 11/13 | 0.8750 | 0.7786 |
| MiniLM | 60 | 10/13 | 0.8125 | 0.7682 |
| MiniLM | 100 | 10/13 | 0.8125 | 0.7682 |
| BGE | 10 | 12/13 | 0.9375 | 0.7943 |
| BGE | 60 | 11/13 | 0.8750 | 0.7865 |
| BGE | 100 | 11/13 | 0.8750 | 0.7865 |

At 10, MiniLM moved the expected T. rex discovery field from rank six to three on `q030`. BGE moved the expected Triceratops skin claim from rank eight to four on `q041`. For each encoder, that was the only question with a change in either metric. The mean Recall@5 gain was 0.0625 for both. Its grouped 95% interval was 0 to 0.136 for MiniLM and 0 to 0.250 for BGE. At 100, every query tied the default on both metrics.

Across the 18 Ask questions, all three settings returned the same citation IDs and abstention decisions for each encoder. MiniLM cited an expected source on 10/13 answerable questions and BGE on 5/13. Each abstained on 5/5 unsupported questions. We kept the app at 60 because each measured retrieval gain rests on a single provisional label and the cited answers were unchanged. The independent label review is still pending. [Full paired results and encoder revisions](development-rank-fusion.json)

To reproduce from `services/ml`, run `.venv/bin/python -m evaluation.compare_fusion` with both encoders provisioned. The command reads the frozen development split and writes `.artifacts/development-rank-fusion.json`.

## What the atlas displays

**Search evidence** uses MiniLM hybrid search over 136 records and displays six evidence cards. The 88-record benchmark above measures the taxon names, claims and dossier fields before the 48 supplementary species descriptions are added. We sent the same 16 positive-target development queries through the live atlas client and verified that all 96 accepted card IDs matched the first six results from the expanded index. We also requested ten results from each index to calculate MRR@10.

| Search at the app’s fusion constant of 60 | Scientific questions with a top-five hit | Name lookups with a top-five hit | Mean Recall@5 on 16 | MRR@10 on 16 |
| --- | ---: | ---: | ---: | ---: |
| 88 records | 10/13 | 3/3 | 0.8125 | 0.7682 |
| 136 records used by the atlas | 11/13 | 3/3 | 0.8750 | 0.7703 |

The T. rex discovery field moved from sixth to fifth on `q030`. The other 15 questions tied on both metrics. The mean difference in Recall@5 was 0.0625, with a grouped 95% interval of 0 to 0.136. One of the 96 cards was a supplementary PBDB description, ranked second for the Ankylosaurus name lookup. All frozen targets in this comparison come from the original 88 records, so the results measure recovery of those targets. Relevance of additional PBDB matches has no independent labels here.

On the 136-record corpus, all 16 questions tied on Recall@5 at constants of 10, 60 and 100. A constant of 10 moved `q030` from fifth to third, increasing MRR@10 by 0.0083. At 100 both metrics tied the native setting on every question. The live client used 60 throughout. Ask draws its answers from the reviewed dossiers. [Per-query card IDs, corpus versions and grouped intervals](development-discovery-scope.json)

With the default local service running and both MiniLM indexes built, run `.venv/bin/python -m evaluation.compare_discovery_scope` from `services/ml`. It invokes the same TypeScript request and validation code as the search dialog, then compares the accepted live cards with the measured ranking.

### Can readers find a specimen record by its catalog entry?

Each of the 48 PBDB descriptions has a distinct type-specimen field. We searched for every field verbatim, then asked “Which species has the type specimen {field}?” with the same value. A hit requires the exact PBDB description that supplied the field. Examples include `CM 84`, fields with catalog annotations, and the free-text value `feather`. This checks recovery of copied source values. These probes have no independent labels for other relevant results or for scientific identification.

| Local search mode | Bare field first | Bare field in first five | Question first | Question in first five | Question in first six |
| --- | ---: | ---: | ---: | ---: | ---: |
| BM25 | 48/48 | 48/48 | 48/48 | 48/48 | 48/48 |
| MiniLM cosine | 3/48 | 16/48 | 6/48 | 22/48 | 26/48 |
| Hybrid, live atlas | 31/48 | 47/48 | 27/48 | 41/48 | 42/48 |

Before the fix, the atlas showed the expected record somewhere in its six cards for all 48 bare fields. Adding the generic question wording pushed six expected records out of view. For `CM 84`, the bare field returned the Diplodocus description first. The full question placed the Archaeopteryx description first and omitted Diplodocus from all six cards. BM25 returned the Diplodocus description first in both forms. The two forms reuse the same 48 sources. [Per-record ranks and pinned lookup settings](pbdb-specimen-lookup.json)

The updated hybrid search places a description first when the question contains exactly one unambiguous primary catalog identifier from the verified PBDB snapshot and the record passes the active search filters. Matching ignores capitalization and repeated whitespace. It preserves catalog boundaries, including suffixes. Free text such as `feather`, partial identifiers, and questions naming multiple catalog entries use the regular ranking. The same 96 live probes now ranked the expected record first **48/48** for each wording. Keyword and cosine results reproduced exactly. The 16-query expanded evidence-search benchmark and the extractive Ask development results also reproduced exactly. [Ranks after the fix](pbdb-specimen-lookup-after.json)

Run `.venv/bin/python -m evaluation.check_specimen_lookup` from `services/ml` with the MiniLM discovery index and loopback service available. Hybrid uses the live atlas client. The two single-method comparisons use the same frozen corpus through the local API.

## Extractive answers

Ask used hybrid retrieval with its existing sufficiency gate. The three name lookups were excluded. Quote checking covered exact source membership and verbatim text.

| Encoder | Answered among 13 answerable | Cited expected source among 13 answerable | Answered among five unsupported | Abstention precision | Abstention recall | Segments with verified quotes |
|---|---:|---:|---:|---:|---:|---:|
| MiniLM (app default) | 1/13 | 1/13 | 0/5 | 5/17 | 5/5 | 2/2 |
| BGE comparison | 2/13 | 1/13 | 1/5 | 4/15 | 4/5 | 7/7 |

One BGE answer to a question about a tyrannosaur's outer covering quoted the horn-and-frill claim from *Triceratops*. Another answered “How long did it live?” using Triceratops evidence even though the reader supplied no subject. Both passed the quote check. The large number of MiniLM abstentions and the BGE examples make subject resolution and topic support the next development questions. Human factual-support scoring and held-out evaluation are pending.

## Reproduce

Start from the service setup with both encoders provisioned. From `services/ml` run `uv run --locked python -m evaluation.run_development`. Node executes the real atlas name search for its three applicable queries. The evaluator verifies the development split hash and corpus version, runs the FastAPI endpoints locally and writes per-query ranks, citations, confidence intervals, model revisions and category counts to `.artifacts/development.json`. It does not tune the service. The checked-in measurement used service commit `643a159` and label freeze `7714106`. [Machine-readable results](tier1-development.json)

## Effect of the topic-support check

In a separate local evaluation process, bypassing the topic-support check while preserving taxon scope, retrieval order, context size and quote validation made each encoder cite an expected source on 10/13 answerable questions. Each also answered 2/5 unsupported questions. The remaining three were rejected by the taxon restriction. With the check enabled, MiniLM cited the target on 1/13 and answered 0/5 unsupported questions. BGE cited the target on 1/13 and answered 1/5 unsupported questions. Reproduce with `uv run --locked python -m evaluation.compare_gate`. [Comparison data](development-without-topic-gate.json)
