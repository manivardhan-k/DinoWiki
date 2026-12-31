# Tier 1 evaluation draft

This checkpoint contains 80 original candidate questions and six fixed unsupported cases written before the authoring agent opened the dossiers. The agent had seen the project brief and its public seed examples. The original TSV digest is abea7958576bffb2c8ffdd3be79ed6226b3f28f79d24c8675e746d1ba0c376a1. Another 12 candidates were written after inspecting the records. Every candidate is AI-authored. Human review is pending.

Both files under authorship contain prospective held-out wording. Keep them away from ranking and threshold development. The six fixed cases are available separately under queries/fixed-unsupported.jsonl. The agent checked their scope against the frozen records without running retrieval. These draft judgments cannot be reported as a human-reviewed benchmark.

The export freezes corpus `cd0f8bd5b11c687d39adccff06db72b6669bb8a7db12bd3b97002fff28ef2fde` in `sources.sha256`. Only asset fields changed in the two dossiers. The query version and split digests track these exported files. Labels, groups and question wording are unchanged. Historical measurements used the original snapshot.

From `services/ml`, run these commands after provisioning both pinned encoders.

```sh
.venv/bin/python -m dinowiki_ml.corpus
.venv/bin/python -m dinowiki_ml.embeddings build minilm
.venv/bin/python -m dinowiki_ml.embeddings build bge
.venv/bin/python -m evaluation.run_smoke
.venv/bin/pytest -q
```

The `--catalog` build uses the current atlas and writes distinct artifacts. The evaluation commands run in-process against the frozen index. For manual HTTP checks, start a separate benchmark service with `.venv/bin/uvicorn --factory dinowiki_ml.main:create_app --host 127.0.0.1 --port 8771`.

## Frozen draft splits

The two main query files contain 43 source-mapped AI judgments. Development has 21 queries (13 answerable, five unsupported or ambiguous, three name lookups). Held-out has 22 (14 answerable, five unsupported, three name lookups). Across both splits, 35 questions were drafted before opening the dossiers and eight afterward. No retrieval was run during selection or labeling. All 43 judgments await human review.

Each target combines the repository-relative JSON path with the taxon slug, record type, a source locator and the dossier version where applicable. Claim locators use the dossier's stable claim ID. Taxon locators use the slug. Field locators are JSON Pointers into the versioned dossier. Multiple target entries are alternative supporting records. The length-measurement pointer refers to one entry within the measurements array. A list-valued locality pointer refers to the complete source list. Match evidence to its origin before computing metrics.

The freeze receipt records file hashes, category counts, authorship timing and expected states for both splits. Source files and positive target IDs or field pointers were checked during export. Taxon-level targets and paraphrases of a claim remain in one split, with zero positive targets or split groups shared. The independent fixed safety suite is separate. Keep the held-out file sealed during tuning. For independent human adjudication, record corrections or acceptance in a versioned review file and preserve these frozen originals. Report these drafts as unreviewed until then.

## Independent review

From `services/ml`, run `.venv/bin/python -m evaluation.review_labels` and open `.artifacts/review/label-review.html` locally. The reviewer can inspect each question before revealing its proposed answer and source excerpts. Select a decision for each question and give a reason for corrections and exclusions. Use **Export progress** to save, then **Import a previous export** to resume. Only the independent reviewer should open the packet while retrieval development continues.

To finalize all 43 decisions, run `.venv/bin/python -m evaluation.review_labels /path/to/dinowiki-label-decisions.json`. The command verifies the corpus, split digests, target identities, and split separation. It saves the reviewer's name, decisions, and included rows in a directory named for the export's SHA-256 under `.artifacts/review/`. The original drafts retain their freeze hashes.

## Scoring finalized labels and grading answers

After an independent reviewer finalizes the labels, run the scorer from `services/ml`. Pass the `reviewed-<SHA256>` directory printed during finalization. Use the development split for comparisons and tuning. Select the held-out split once the retrieval settings and answer gate are final.

```sh
.venv/bin/python -m evaluation.run_reviewed score "$review_directory" --split dev
.venv/bin/python -m evaluation.run_reviewed score "$review_directory" --split held-out
```

The scorer reconstructs the adjudication from the reviewer’s decision export, checks the chosen JSONL split against it, and binds results to the corpus, reviewer export, implementation hash and model revisions. Each directory named for the run’s SHA-256 contains `benchmark.json`, a readable `report.md`, and a blank `answer-review.json`. The benchmark covers BM25, both encoders and their hybrid results, deterministic name search where applicable, abstention and literal quote verification. For Recall@5 and reciprocal rank at 10, the JSON records each positive-target question’s difference from BM25. The report counts wins, ties and losses and gives the mean difference with a grouped bootstrap interval. A cohort with no examples has an undefined rate. Human exclusions and all metric denominators are recorded.

For manual factual-support assessment, copy `answer-review.json` to a separate file. Enter the reviewer name and elapsed minutes. For each encoder and question, mark the response acceptable or unacceptable against the requirements and explain any failure. Rate each returned segment `supported`, `partial`, or `unsupported` against its displayed evidence and explain each partial or unsupported rating. An abstention has zero segments and still needs a case judgment. Import the completed copy with the following command.

```sh
.venv/bin/python -m evaluation.run_reviewed grade "$run_directory" "$completed_form"
```

The importer checks the questions, model outputs, source text and run digest before saving the reviewer’s ratings, failure reasons and elapsed time. Completed held-out cases are for final assessment and should stay out of retrieval development.

## Comparing generated and extractive answers

The offline experiment compares the app's extractive Ask answer and a pinned local Qwen model with and without retrieved evidence. To exercise it using only public cases, run `.venv/bin/python -m evaluation.compare_generation public`. For independently adjudicated questions, use the finalized review directory from the earlier steps.

```sh
.venv/bin/python -m evaluation.compare_generation reviewed "$review_directory" --split dev
.venv/bin/python -m evaluation.compare_generation reviewed "$review_directory" --split held-out
```

Run the held-out comparison after freezing the settings and completing independent label review. The local run directory contains `benchmark.json`, `report.md` and `answer-review.json`. Assess the raw answer segments against the reference evidence and record whether the answer meets the requirements. The form identifies the evidence supplied to the model, its raw output and any simulated extractive fallback. Raw outputs can contain unsupported statements and invented citations. Keep them local. Import the completed form with `.venv/bin/python -m evaluation.run_reviewed grade "$run_directory" "$completed_form"`. [Public comparison](../../../docs/benchmarks/generation-comparison.md)

## Running the development baseline

From `services/ml`, run `uv run --locked python -m evaluation.run_development` after building both local encoder indexes. This evaluates the frozen development split through the service and calls the existing TypeScript name search for taxon lookups. The per-query output is stored in `.artifacts/development.json`. The [benchmark report](../../../docs/benchmarks/tier1-development.md) explains the denominators and known failures.

Run `.venv/bin/python -m evaluation.compare_fusion` to compare the native rank-fusion constant with 10 and 100 on the same development queries. The report includes per-query differences, grouped intervals, and changes to Ask citations and abstentions for each encoder. [Rank-fusion comparison](../../../docs/benchmarks/tier1-development.md#comparing-rank-fusion-constants)

To reproduce the original comparison, run `.venv/bin/python -m evaluation.compare_discovery_scope` from a checkout of `8505def`, with the matching service on loopback and both original MiniLM indexes available. It checks the 88-record benchmark against the historical 136-record evidence search and verifies each card using that version of the atlas client. [Historical app results](../../../docs/benchmarks/tier1-development.md#what-the-atlas-displays)

For a direct source-lookup check, `.venv/bin/python -m evaluation.check_specimen_lookup` uses every nonempty frozen PBDB type-specimen field in bare and question form. It records where the description from that same PBDB record appears in the first six results under keyword, semantic and hybrid search. [Specimen lookup results](../../../docs/benchmarks/pbdb-specimen-lookup.json)

## Paper passage size

From `services/ml`, run `.venv/bin/python -m evaluation.compare_paper_sizes` after provisioning both encoders, the admitted JATS files and the literature indexes. The experiment uses separate provisional paper questions in `queries/paper-size-probes.tsv` and paragraph-level offsets in `queries/paper-size-labels.json`. It writes per-question ranks to [the benchmark report](../../../docs/benchmarks/paper-chunk-size.md).

## Visual review

The original visual benchmark is separate. The [worksheet tests](../tests/test_visual_review.py) use synthetic parents and views to exercise family exclusion and partial scoring. The exported corpus contains no render set.
