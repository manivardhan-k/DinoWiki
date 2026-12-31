# How much paper text should one search result show?

Keep the existing 180-token limit for **Search papers**. Across eight questions with provisional source spans, each hybrid search returned the complete span in its first five results for four questions at 180 tokens and two at 90. The smaller size did improve first-place BM25 hits from one to two. Eight AI-labeled questions across four answer-bearing papers are too few for a general accuracy estimate.

| Retrieval method | 180 tokens, top 1 / top 5 | 90 tokens, top 1 / top 5 | 180 tokens, MRR@10 | 90 tokens, MRR@10 |
| --- | --- | --- | --- | --- |
| BM25 | 1/8 · 4/8 | 2/8 · 3/8 | 0.271 | 0.313 |
| MiniLM cosine | 0/8 · 3/8 | 0/8 · 1/8 | 0.115 | 0.068 |
| MiniLM hybrid | 1/8 · 4/8 | 1/8 · 2/8 | 0.257 | 0.190 |
| BGE cosine | 0/8 · 4/8 | 0/8 · 2/8 | 0.223 | 0.118 |
| BGE hybrid | 1/8 · 4/8 | 1/8 · 2/8 | 0.303 | 0.219 |

Each candidate was written before inspecting rankings. Source annotation then used the original allowlisted XML. Eight of ten candidates had a specific answer span. The two questions about T. rex mass had no support in the two admitted introductory paragraphs and were excluded before ranking. Independent human annotation is pending. These paper questions are separate from the atlas evaluation split.

The 90-token variant subdivides the same 75 admitted excerpts, retaining their original locations and all non-whitespace text. It produces 161 passages across the same five papers. Direct comparison with the source XML verified 75/75 larger and 161/161 smaller locators. Both tokenizers reached their respective experimental limits without exceeding them.

A hit requires one returned passage containing the entire labeled source span. A parallel statement elsewhere in the same paper receives no credit. All eight labels fit in a single 180-token passage. Only six fit at 90 tokens. The smaller boundaries split the combat caveat and the dental wear-testing method. The denominator remains eight for both sizes. MRR@10 gives a first-place hit one point, a second-place hit half a point and a miss in the first ten zero.

The questions and source offsets were committed at `38bd375` before the run. Run `.venv/bin/python -m evaluation.compare_paper_sizes` from `services/ml` after building the paper corpus and both local literature indexes. The output records the corpus version, label checksum, per-paper counts and first rank for every labeled question. [Machine-readable results](paper-chunk-size.json)
