# DinoWiki discovery progress

> Historical experiment notes. See the [current export](../README.md) for available inputs, features and package versions.

## December 4, 2026 · baseline and decisions

The original working tree is on `master` at `7939403`. All 18 modified and seven untracked files were copied into a separate Git worktree, checked byte-for-byte, and committed locally at `d1bc3c8` on `codex/dinowiki-atlas-snapshot`. The implementation branch is `codex/dinowiki-discovery`, under `.worktrees/dinowiki-discovery`. The original checkout retains its pending work.

Baseline on Node 26.10.0 and Next 16.3.0: `npm run check` passed 67 tests in 15 files, lint, all three validators and the build. The production manifest matched all 50 taxon paths. All ten aliases returned the expected first result. The name search returned no hits for “scaly skin” or “horns and frill”. The original dependency audit exited 1 with nine moderate, seven high and two critical advisories. Chromium results and subsequent changes follow below.

### Implementation decisions recorded before retrieval

1. The existing TypeScript search owns names, aliases and ordering. An opt-in client surface adds evidence below those matches. It calls loopback with a timeout and cancels obsolete requests. The static taxon routes continue to build independently of Python.
2. The service reads the taxon index, references and the explicitly registered dossier JSON files. Each claim key includes slug, claim ID and record version. A sorted SHA-256 manifest binds the index to the raw authoritative files. Responses join review metadata from those files. A missing or changed source closes evidence endpoints until a rebuild.
3. Ingest names for all taxa. Each reviewed claim keeps its statement and any limitation together. Index visible dossier fields with source locators. Bibliography is for citation display. Supplementary material has its own review layer. A name-only entry cannot support an answer.
4. Rank records first. Rank each taxon by its best result and keep at most three supporting record IDs. BM25 and normalized cosine rankings feed reciprocal rank fusion with an initial constant of 60.
5. For answers, match the requested taxon, use only reviewed claim or field evidence, and require positive topic support. Calibrate lexical support and cosine thresholds using reviewed development labels only. Treat scores as retrieval signals. Abstain on missing support and show closest evidence separately. Earliest smoke and negative cases precede tuning. Quote and ID checks are independent of ranking.
6. The DOI gate requires at least five verified, reusable, machine-readable full texts from the eleven existing DOI records. The initial independent rights check found at least five. Freeze only positively cleared papers, with attributions, exact locators, terms and hashes. Keep local passage work separate from the Tier 1 answer path. See the per-paper audit when recorded.
7. Small versioned manifests and exact vector search fit the corpus. The local build command owns index writes. The HTTP API reads artifacts and has no write access through its routes.
8. Keep the snapshot branch stable. Work on the separate discovery branch. Use the installed Next 16 guides for Client Components, build-time public environment variables and static params.
9. Use a new CPython 3.12.13 environment under `services/ml`. On this Apple Silicon machine, test official CPU ONNX exports of MiniLM and BGE with their native tokenizers, pooling, lengths and query instructions. This avoids loading the PyTorch training stack for inference. Store pinned weights locally, separately from Git.
10. Bind the service to `127.0.0.1:8765`. Allow browser origins on localhost and 127.0.0.1 at ports 3000 and 4173. The browser uses `NEXT_PUBLIC_DINOWIKI_ML_URL`. Provisioning is an explicit offline-preparation step. Query text stays on this machine.

### Files, API and order of work

- `services/ml/dinowiki_ml/` owns source validation, deterministic ingestion, the optional vector index, retrieval, extractive answering and the local API. `services/ml/tests/` covers stale sources, key collisions, citation validation, insufficient evidence and offline behavior.
- `GET /health` exposes independent source, keyword, vector and generation readiness. `POST /search/text` accepts query, mode, filters and bounded result count. `POST /ask` returns cited segments or explicitly insufficient closest evidence. The checked-in FastAPI schemas supply the detailed wire contract.
- The search dialog and typed client consume these endpoints. The plain name search continues to work while the service is stopped. Unit and browser regression cases cover both paths.
- Freeze evaluation labels independently of retrieval. Keep public smoke cases and a fixed unsupported suite separate from grouped development and held-out queries. Mark AI drafts and human review separately. Compare the encoders, BM25 and fusion with reproducible commands and denominators. Visual retrieval follows the P0 gates.

### December 5 · overnight checkpoint

Original Chromium suite passed 13 of 13 with one worker. The independent paper-rights audit cleared five of eleven papers. See [the paper audit](ml-paper-access.md), including the Hutchinson correction. No paper passages have been ingested yet.

The pinned service environment, deterministic Tier 1 ingestion and health endpoint are runnable. The initial four Python tests passed. Rebuild produced 88 records (50 names, 16 claims and 22 dossier fields) from four source files, version `d88fb943d87ead50315e3a1fd5f5dd4ec83d6cba37228512241dbab54d5adf04`. The separate evaluation folder contains 80 blind AI-authored candidates, six fixed unsupported cases and 12 candidates written after reading sources. The main splits and human judgments are pending. Preserve the evaluation inputs and avoid viewing prospective held-out wording during development.

### December 5 · discovery service and atlas integration

The local API serves typed search and extractive answers. BM25, MiniLM, BGE and reciprocal rank fusion run offline. Each encoder built 88 normalized vectors of 384 dimensions and reused all 88 on its second build. The service defaults to MiniLM and reports keyword fallback explicitly when its weights are missing. Existing name results remain at the top of the search dialog. Ask renders exact quotes, scientific metadata, source links and competing interpretations. Its sufficiency thresholds are provisional. Optional generation is unavailable.

On this branch `npm run check` passed 83/83 unit and component tests, all three validators, lint, TypeScript and the production build. The production manifest matched all 50 taxon routes. `python -m pytest -q` passed 20/20 with both real encoders. Three focused Chromium flows passed with a fixture service and a simulated network refusal. See the later handoff for the full browser run.

Run `uv run --locked python -m evaluation.run_smoke` under `services/ml`. This writes `.artifacts/public-smoke.json`. The three public questions concern scale coverage, horn use and original color. BM25 placed the expected claim at ranks 1, 2 and 1. Both dense encoders placed it first for all three. MiniLM hybrid ranked it 1, 2 and 1, while BGE hybrid ranked it first all three times. With either encoder the system abstained on 6/6 fixed unsupported questions and showed closest evidence for all six. On the three answerable public cases the extractive path cited its target for 2/3 with MiniLM and 3/3 with BGE. MiniLM retrieved the horn-use claim but abstained on “Did horns prove combat?” Retain that failure for development calibration. These public questions provide smoke coverage only.

Next: finish source-locator labels grouped by target, obtain human judgment before interpreting the held-out benchmark, calibrate the gate on development only and retain a reproducible report. Time-box Tier 2; restrict paper passages to the verified list and retain the correction and rights conditions. The local generator, visual retrieval, portfolio demo and final release evaluation remain open. No reviewed data or reconstruction state was edited.

**Handoff at the 03:23 Eastern quota check.** Implementation commit `643a159`. The full single-worker Chromium run with `DINOWIKI_LIVE_TEST=1` passed 16/17. All four discovery flows passed, including actual hybrid search, extractive Ask and abstention through loopback. The existing 3D orientation test timed out clicking Top view after a screenshot. It passed on the original checkout. First rerun `npm run test:e2e -- --workers=1 -g 'snaps and drags'` on this branch and investigate any recurrence before closing the regression gate. The account reported 2% five-hour and 7% weekly remaining at the last check. The next run is set for 08:25 Eastern, December 5. Before further work recheck both windows. The implementation team did not inspect any held-out output.

### December 5 · morning checkpoint

The isolated Chromium rerun of the orientation test passed in 15.1 seconds (20.8 seconds including startup). The previous full run remains 16/17, with all four discovery flows passing. The frozen evaluation has 21 development and 22 held-out queries. Both file digests match the freeze receipt, with zero shared target or split-group keys. Human review and held-out measurements are pending. Continue next with dev-only evaluation tooling, then the remaining plan milestones. Both encoders, the backend and the browser checks are reproducible from this branch. The five-hour allowance refreshed, but weekly capacity reached the requested 5% reserve. The next continuation is scheduled for Thursday, December 10, 2026 at 1:15 p.m. Eastern, after the weekly reset.

### December 5 · development retrieval and answer baseline

The owner lowered the weekly reserve to 1%. The five-hour reserve is 5%. The single continuation remains scheduled after the weekly reset on Thursday, December 10 at 1:15 p.m. Eastern.

The [development report](benchmarks/tier1-development.md) and its accompanying JSON cover all 21 development queries. BGE cosine found a labeled target in the first five results for 13/13 scientific questions, MiniLM hybrid for 10/13 and BM25 for 8/13. MiniLM Ask cited an expected source on 1/13 while abstaining on 5/5 unsupported questions. BGE Ask produced a wrong-taxon answer and answered an ambiguous question without a named subject. Python tests passed 24/24. All judgments are provisional and the held-out split stayed sealed.

Next compare the current gate with a retrieval-only baseline under identical taxon scope. Address ambiguous subjects and cross-taxon evidence, verify on the public negative suite, and compare with this saved baseline before any release decision. Human review and the remaining corpus, evaluation and visual milestones are still open.

**1% weekly checkpoint.** The offline topic-gate comparison is complete on all 18 development Ask queries. With that one check bypassed, both encoders cited a target on 10/13 answerable questions and answered 2/5 unsupported questions. The live service still uses its gate. Next address subject resolution and calibration against this measured trade-off, with independent review and the held-out run still open. Next scheduled run is December 10 at 1:15 p.m. Eastern.

### December 5 · calibrated answers and complete browser regression

The default MiniLM Ask path cited an expected source on 10/13 answerable development questions, up from 1/13. It abstained on 5/5 unsupported development questions and 6/6 fixed cases. BGE cited its expected target on 5/13 and abstained on the same negatives. See [calibration and residual misses](benchmarks/tier1-answer-calibration.md) and the separate [performance benchmark](benchmarks/tier1-performance.md) for the pre-calibration service. Both split digests still match the freeze. Human field and claim support judgments and the held-out evaluation are pending.

The full atlas check passed 83/83 tests and all validators. The build contained exactly 50 taxon routes. The single-worker Chromium suite passed 17/17 with zero retries, including live Ask, ambiguous-subject abstention and the orientation test. The service suite passed 33/33. The optional pinned local generator was tried on three answerable questions, with one mechanically accepted candidate and two extractive fallbacks. The accepted text had a taxon-name typo and omitted the competing interpretation. Generation remains experimental and the UI uses extractive evidence.

Next advance independent human label review, run the frozen held-out evaluation after review, and continue time-boxed supplementary descriptions and licensed passages under their documented scope. Optional generator integration needs stronger support and uncertainty checks. Visual retrieval and release documentation remain open. The live weekly reset now falls at 09:14 Eastern on Thursday, December 10. The single continuation is active for **09:20 Eastern that day**. Preserve the 1% weekly and 5% five-hour reserves.

### December 5 · source collection and independent review packet

From `services/ml`, `.venv/bin/python -m evaluation.review_labels` generated `.artifacts/review/label-review.html` with all 43 questions (21 development, 22 held out). Generation verified both frozen split hashes and resolved each original target against the corpus. The offline page lets an independent reviewer accept, correct, or exclude drafts and export decisions. A completed export can be supplied as the positional argument to the same command. Human adjudication, browser verification of the review workflow, and held-out scoring are pending.

The Paleobiology Database source snapshot at `services/ml/sources/pbdb-taxa.json` contains 48 exact species matches for the 48 index-only taxa. Its SHA-256 is `2f85767ede3312509717443f39906e49c7c43efa6cc032e251f39ab08ebcacdf`. Source rank and attribution matter when deriving descriptions, especially for inherited diets. Three of five allowlisted full-text articles were retrieved and verified in `services/ml/.cache/papers/` (PMC3192160, PMC2617760 and PMC9374759). The retrieval receipts are in that directory's `access.json`. PMC13644910 and PMC4640618 remain outstanding. For the corrected Hutchinson paper, only the first two direct paragraphs of the Introduction have been reviewed as unaffected background. Supplementary records and articles are not yet searchable. Ask continues to use the reviewed dossiers.

The five-hour meter reached 0% between checks with 84% weekly remaining. The five-hour reserve is 5% and the weekly reserve is 1%. The active one-time continuation is scheduled for Saturday, December 5 at 2:40 p.m. Eastern, after the 2:32 p.m. five-hour reset. Resume serially. Verify the review workflow with synthetic decisions, then implement a source-attributed supplement adapter and continue the remaining paper retrieval independently of human adjudication.

### December 5 · independent review verification and updated reserves

The owner set new reserves of **7% five-hour and 2% weekly**. The single continuation is now scheduled for **Saturday, December 5 at 2:55 p.m. Eastern**, after the current five-hour reset at 2:46 p.m.

Chromium opened the generated packet and traversed all 43 questions with zero decisions filled and every proposed judgment initially collapsed. A separate two-question synthetic browser test passed export, import, resumption, and rejection of an unrelated export. The Python suite passed 34/34, including synthetic corrections, exclusions, incomplete exports and split overlap. No human decisions have been submitted. The [review instructions](../services/ml/evaluation/README.md) cover completing and importing a real review.

### December 5 · supplementary species search

The live atlas evidence search includes all 48 index-only species in a frozen supplementary layer, version `67b0b8c2539a904e3a41b3a4b3300380322a3fa92b97f758c57fdc8dac834c34`. Each description has a PBDB link, license, access date and content hash. Of the 48 source records, 38 have a named family, 48 identify a type specimen and 47 supply a diet category with its taxonomic basis. Diet wording retains that basis. Ask still uses its original Tier 1 version and abstained when asked for a specimen documented only by the supplement.

MiniLM and BGE each added 48 new vectors to the 88 existing records. Both rebuilds reused all 136 vectors. The normal loopback service reports both indexes ready. The full atlas check passed 84/84 unit tests and all validators, the build produced 50 static taxon routes, and the Python suite passed 36/36. The Chromium discovery flows passed with live supplementary text, provenance links and Ask abstention. An existing 3D orientation test reached the suite's 30-second limit during one full rerun.

The offline `evaluation.specimen_lookup` check used each source's verbatim type-specimen string as a query against the full discovery corpus. There were 48 probes. The columns show counts for the correct species description. These are literal lookup checks. Natural-language relevance and held-out quality still require independent judgments.

| Retrieval | Ranked first | In first five |
|---|---:|---:|
| BM25 | 48/48 | 48/48 |
| MiniLM cosine | 3/48 | 16/48 |
| MiniLM hybrid | 31/48 | 47/48 |
| BGE cosine | 4/48 | 14/48 |
| BGE hybrid | 30/48 | 46/48 |

### December 5 · licensed paper passage corpus

All 5/5 allowlisted papers passed DOI, PMCID, body, license and file-hash checks. The local passage search covers 75 unreviewed excerpts, 44 associated with Triceratops and 31 with Tyrannosaurus. Each excerpt resolves to the original section, paragraph and character span. The corrected Hutchinson paper contributes only its two previously cleared introductory paragraphs. The reproducible freeze is `c18e865cfb0602d66614cd20dbbdb53879050ffc1a627ca1fa7c9a0335cf29ec`. Git tracks the passage metadata and hashes. The article XML and passage text are local and ignored. [Per-paper counts](ml-paper-access.md)

The offline command supports keyword, cosine and hybrid literature search. MiniLM and BGE each built 75 vectors, and each reused all 75 on a second build. The query `Triceratops tooth wear` returned the 2015 Erickson dentition paper in the hybrid smoke check. This demonstrates the lookup workflow. Independent paper relevance measurements are pending. [Setup and search commands](../services/ml/README.md)

The Python suite passed 39/39. The full live Chromium suite passed 18/18 with one worker, zero retries and a 60-second per-test allowance. A prior 30-second run had timed out in the existing 3D orientation test. The atlas service on its default loopback port reports the 48 supplementary species records ready. The next implementation milestone is literature search through the local API and atlas UI, with publication metadata, verified excerpt hashes, and continued isolation from Ask. Human adjudication, held-out scoring and visual retrieval remain open. The active continuation is Saturday, December 5 at 2:55 p.m. Eastern, with 7% five-hour and 2% weekly reserves.

For the release check, Git showed identical `data/`, `production/` and `.local-tools/` trees at the owner-approved snapshot `d1bc3c8` and the literature checkpoint `b9fa231`. Both frozen query files still match their original digests. The 75 tracked passage entries contain metadata and hashes only. No XML, local cache or generated literature text is tracked.

### December 5 · paper search in the atlas

**Search papers** exposes the 75 unreviewed passages through the ordinary search dialog and local `/search/text` API. Results link to the paper and taxon, name the authors and license, and show the section, paragraph and character span. Both the server and browser check the text against the frozen SHA-256. The live browser test retrieved the Erickson dentition paper for `Triceratops tooth wear`, then changed a returned excerpt in transit and verified that the atlas withheld the altered result. A damaged paper index returned 503 while the quoted-dossier Ask path kept its previous response.

The full atlas check passed 86/86 unit tests and all validators, with 50 static taxon routes. All 19 Chromium tests passed with one worker and zero retries, and the service suite passed 40/40. The next run is scheduled for December 5 at 8:05 p.m. Eastern after the 7:55 p.m. reset. The reserves are 7% five-hour and 2% weekly.

### December 5 · scoring independently reviewed labels

The reviewed-label scorer validates the final human export, records excluded questions, compares five retrieval configurations and deterministic name lookup, and saves a Markdown report, machine-readable metrics and a blank factual-support review. A second importer validates each case and segment against the recorded answer, including a reason for each partial or unsupported segment and the reviewer’s elapsed time. [Reviewer and scoring commands](../services/ml/evaluation/README.md)

Synthetic reviews exercised finalization checks, scoring through both real encoders, exclusions, empty cohorts, repeat runs, per-segment grading, and rejection of modified outputs. The service suite passed 43/43. The separate 21-question development rerun reproduced MiniLM Ask at 10/13 expected citations and 5/5 correct abstentions. There are zero finalized human reviews on disk. The 22 held-out questions have not been scored.

### December 5 · walkthrough and clean installation

A historical walkthrough (omitted here) followed a natural-language search to a claim, opens the source of a qualified answer, shows abstention, and ends with the provisional development measures and a missed question. Chromium played the complete 1440 × 900 video. Both README screenshots and the closing benchmark frame were visually checked.

Two fresh temporary checkouts of `174c449` installed the locked Python environment, rebuilt all six MiniLM/BGE indexes, verified the 88 atlas records, 48 descriptions and 75 passages, returned a cited paper result, abstained on the unsupported query and passed all 43 service tests. The first install downloaded missing locked wheels. The second used `uv sync --locked --offline` with the warmed wheel cache. Both reused the verified local model files and paper XML.

Next continue with the planned passage chunk-size comparison and the visual corpus import and rights checks. Preserve the original held-out text until independent adjudication is finalized. The scheduled continuation is December 5 at 8:05 p.m. Eastern.

### December 5 · paper passage size

The two-size comparison used ten separate AI-drafted questions. Eight had an answer-bearing span in the admitted full text. The 180-token limit retained all eight spans and both hybrid methods found four in their first five results. The 90-token limit retained six whole spans and each hybrid found two in its first five. The 75 and 161 passage locators respectively all resolved to the frozen source, and the service suite passed 44/44. Keep the 180-token paper-search setting. Human relevance judgments and the final atlas held-out evaluation are pending. [Report and per-query ranks](benchmarks/paper-chunk-size.md)

### December 5 · image corpus

Three of the four published GLBs rendered successfully. The verified image freeze holds 18 neutral views across two taxa plus 54 internal distractors. Tyrant King remains excluded after Blender rejected its required KTX2 texture extension. The production SUE audit shares a model hash with the public SUE mount and is grouped with it for evaluation. [Asset rights, visual checks and rebuild](ml-visual-corpus.md)

### December 5 · CLIP retrieval

Both image search routes work with the pinned local 512-dimensional encoder. The first build encoded 72 images and the second reused the complete index. All twenty returned thumbnails across four text smoke queries matched their verified hashes. The horned fossil query ranked SUE ahead of Hatcher, and the skin-color query returned colorless skeleton views. A family-exclusion test removed both public SUE and the matching production audit. All 45 service tests passed. The 18 visual review prompts were drafted before these searches. Human visual judgments and final atlas held-out scoring remain pending.

**Search views** is available in the atlas search dialog. **Find similar views** starts a second search from the selected image. The browser verifies each PNG against the frozen metadata before showing it with the role, rights and credit. The live Chromium discovery suite passed 6/6, including rejection of a deliberately changed thumbnail. The atlas check passed 86/86 unit tests, all validators, TypeScript and the build of 50 taxon pages. The local API is running on port 8765.

Continue after the five-hour reset on Sunday, December 6 at 1:15 a.m. Eastern. The next independent work is to run the entire Chromium suite with visual search enabled and prepare a blinded image-review worksheet from the frozen rubric. The 22 atlas held-out questions still await independent human adjudication. Preserve 7% of the five-hour window and 2% of the weekly window.

### December 5 · visual evaluation and release verification

The offline visual worksheet embeds all 18 verified public PNGs. A reviewer can judge 306 question/view pairs across 18 prompts, with candidates shuffled and all rankings hidden. The scoring command checks the frozen rubric, corpus, eligible views, reviewer and reasons. It reports the number of queries where each metric is defined. No independent human export has been received. The service suite passed 47/47, including synthetic tests for partial, uncertain and empty-positive reviews. The live browser verified a sample export, file restore, reload, full-size viewing, mobile width and zero network requests from the worksheet. [Review and scoring commands](../services/ml/evaluation/README.md)

The cataloged parent model ranked first for four of five text probes. Among 90 neighbor positions from 18 queries with the entire query family excluded, 77 were drafts when the draft role was enabled. On this M2 Pro, text-to-image took 4.19 seconds on a fresh worker and 28.7 ms warm at the median. Index-only image similarity took 4.3 ms warm. [Results, denominators and timings](benchmarks/visual-diagnostics.md)

The original 20-test live suite passed on the development server with one worker, zero retries and a 120-second allowance. At 60 seconds, the roll interaction timed out. A later run including the new worksheet reproduced an intermittent missing 3D orientation button under the development server. The npm release audit again reported 9 moderate, 7 high and 2 critical advisories. The frontend lockfile is byte-identical to the owner snapshot and the severity counts match its original audit.

**The production build passed all 21 live Chromium cases in 57.1 seconds**, with one worker, zero retries and zero skips. The atlas check passed lint, 86 unit tests, all three validators, TypeScript and static generation of the 50 taxon pages. Chromium played the 35.24-second, 1440 × 900 internal walkthrough through its final frame, including SUE image search and similar views with license and attribution.

The next run is scheduled for Sunday, December 6 at 3:55 a.m. Eastern after the updated five-hour reset. Continue with a clean setup and rebuild of the optional visual layer, including checking that the base install still works without the visual dependencies. The two earlier clean installs predate OpenCLIP. Human visual judgments and the 22 held-out atlas questions still await independent review. Keep the 7% five-hour and 2% weekly reserves.

### December 6 · clean install and reproducible image index

A fresh source export of `2fc11c3` installed the base service from the locked wheel cache. It indexed all 88 atlas records, returned five keyword hits for `horns and frill`, abstained on the Velociraptor skin question and returned HTTP 503 for optional image search. PyTorch, OpenCLIP and Pillow were absent. The base suite passed 41 tests and skipped six that needed optional local inputs.

The visual install fetched the pinned 605,143,316-byte OpenCLIP weights and rendered all 18 public views from the three GLBs in Blender 5.2.2 LTS. Every regenerated pixel matched the original. All 18 PNGs differed in their date field, and four also differed in render duration. Applying the rebuild fix to this export restored all 18 original file hashes. A second build restored zero. The complete 72-image freeze, including the 54 draft views, retained its original digest. [Rebuild commands](ml-visual-corpus.md)

The clean index encoded all 72 images once and reused all 72 on its second build. Its 72 × 512 matrix matched the original element for element, with a maximum absolute difference of 0. Five of five SUE thumbnails returned by the text endpoint matched their source SHA-256. All five neighbors in the family-excluded smoke came from other families. With the verified local text-model files and five licensed XML files restored as inputs, the export rebuilt all six text indexes and passed 49/49 service tests. The development worktree also passed 49/49. The review labels and corpus receipt are unchanged.

A second, fresh export of the committed fix at `047977a` installed the locked packages offline. It reused the verified weights and licensed XML as inputs, rerendered the three original GLBs and rebuilt all six text indexes. It independently recovered the same 72 image hashes and 36,864 vector values, reused the visual index on its second build and passed 49/49 service tests.

The live `/health` now reports the frozen image index, PNG integrity and image-to-image readiness. A normal check verified 72 images without importing PyTorch or OpenCLIP. An explicit encoder probe reported ready and a real text search returned five SUE views. A separate base-only environment served five similar views from the precomputed index while text-to-image returned HTTP 503. Regression checks detected a same-size PNG edit, a missing thumbnail, a damaged or missing index and an encoder that failed to load. [Health response and probe](../services/ml/README.md)

### December 6 · encoder timings and architecture

On the M2 Pro, embedding the 88 distinct atlas texts took a median of 665 ms with MiniLM and 1,317 ms with BGE across five fresh workers per encoder. All ten 88 × 384 matrices exactly matched their saved index. The architecture note traces the public horn-use, Velociraptor skin and tooth-wear queries to their live outputs and explains the separate CLIP corpus. [Encoder measurements](benchmarks/tier1-performance.md) · [Architecture and evaluation](notes/03-from-question-to-evidence.md)

The live production atlas passed all 21 Chromium cases in 59.1 seconds with one worker, zero retries and zero skips after the API update. Both frozen text split digests still match. The 22 held-out questions, per-segment factual support and anatomical relevance of image matches await independent human review. The next scheduled run is Sunday, December 6 at 9:05 a.m. Eastern. Check for finalized review exports first. If they are still pending, consolidate the release checklist against the plan's hard gates and the dated test and audit receipts. Preserve the 7% five-hour and 2% weekly reserves.

### December 6 · release gates

A fresh export of `6a46296` passed `npm run check` using the installed frontend dependencies. The checkout had no Python environment or generated ML indexes. All 86 frontend tests and all three validators passed. The production prerender manifest contained exactly 50 taxon routes.

| Gate | Evidence |
| --- | --- |
| Name lookup and service outages | All ten aliases retain their full baseline results. A live browser case checks keyboard navigation when the service is unreachable. [Search contracts](../tests/search/discovery.test.ts) · [Chromium cases](../tests/e2e/discovery.spec.ts) |
| Evidence identity, citation and uncertainty | The service tests cover cross-dossier ID collisions, stale sources, verbatim quotes and competing interpretations. The browser client rejects a changed quote or invented ID. [Corpus tests](../services/ml/tests/test_corpus.py) · [Answer tests](../services/ml/tests/test_discovery.py) |
| Abstention and instruction handling | Both encoders abstained on all six fixed unsupported questions and supplied closest evidence. Retrieved instructions are exercised as inert source text. [Calibration](benchmarks/tier1-answer-calibration.md) · [Service tests](../services/ml/tests/test_discovery.py) |
| Scientific records and publication | Git tree comparison to the owner snapshot confirms identical `data/`, `production/` and `.local-tools/`. The worktree tracks neither model weights nor cached paper XML. |
| Release limits | The December 5 npm audit recorded nine moderate, seven high and two critical advisories on the original lockfile. Human factual-support and visual relevance scores remain pending. |

At the next run, check for independent review exports and finish the dependency-license inventory for the locked service and frontend. The paper and model rights are already recorded in their setup guides.

### December 6 · dependency licenses and clean frontend install

The clean Mac install accounts for 482 npm packages and 51 Python distributions with license evidence. Across both lockfiles, 680/681 entries have a declaration or packaged notice. The CUDA Toolkit metapackage used on other platforms omits its own license. The clean `npm ci` checkout passed all 86 frontend tests, the three validators and the production build with 50 prerendered taxon routes. The local Qwen model still matches its pinned digest and includes an Apache-2.0 license. [Inventory and reproducible check](ml-dependency-licenses.md)

### December 6 · generation comparison

On four public prompts, extractive Ask returned 5/5 verified segments and abstained on the unsupported question. The local Qwen model paired with retrieved records passed mechanical citation checks on 2/3 candidates. For the original-color question it returned a matching quote with an unresolvable ID and fell back to the extractive answer. The same model given zero records filled in citation fields on all four prompts. No generated candidate is exposed by the app. The benchmark can run on independently finalized labels and issue a per-segment human review form. The service suite passed 54/54. [Results, measurements and reproduction](benchmarks/generation-comparison.md)

The text evaluator now reports questions and split groups by labeled subject. The 21 development questions span 13 groups. Nine of the 13 answerable questions concern T. rex and four concern Triceratops. The development rerun reproduced MiniLM's 10/13 expected citations and 5/5 correct abstentions. All 55 service tests passed. [Counts by subject and expected state](benchmarks/tier1-answer-calibration.md)

The next scheduled check is **Sunday, December 6 at 2:10 p.m. Eastern** after the 2:05 p.m. five-hour reset. Keep 7% five-hour and 2% weekly. The independent review forms are `services/ml/.artifacts/review/label-review.html` and `visual-review.html`. When a reviewer returns the JSON decisions, finalize the text labels, score the appropriate split, and use the recorded answer outputs for the separate factual-support review. The visual scorer accepts its own review export. Until those decisions arrive, keep the frozen held-out wording sealed and its quality metrics pending. [Review workflow](../services/ml/evaluation/README.md)

### December 6 · answers and record coverage in the production atlas

The Ask service returns reviewed extracts or abstains. The browser previously accepted a generated sentence accompanied by a genuine quote and record ID. It now enforces the service contract and checks that each displayed sentence matches its cited quote. An end-to-end regression confirms that an invented sentence with a genuine citation is withheld. The production build passed all 22 Chromium cases with one worker and zero retries, including the live text and image flows. The atlas check passed 88 unit tests, three validators and the build of 50 taxon pages. All 55 service tests passed.

The release check passed every frozen text record through the atlas client against the running service. It covered 50 taxon names, 16 claims, 22 reviewed fields, 48 PBDB descriptions and 75 paper passages. All 72 PNG digests matched. The 18 public views returned similar images and all 54 drafts returned HTTP 404 until explicitly requested. These checks measure record coverage and integrity. Independent factual-support and image-relevance judgments are still outstanding. [Run the coverage check](../services/ml/README.md#verify-the-running-service-against-the-atlas)

The next check is scheduled for **Sunday, December 6 at 2:40 p.m. Eastern**, after the updated 2:33 p.m. five-hour reset. Check for reviewer exports before scoring the 22 held-out questions. Preserve the 7% five-hour and 2% weekly reserves.

### December 6 · paired retrieval comparisons

The development rerun records per-question differences from BM25, win/tie/loss counts and grouped 95% bootstrap intervals for both encoders and their hybrids. BGE cosine improved Recall@5 on six of the 16 positive-target questions and tied on ten. MiniLM cosine improved five, tied on nine and lost two. Both MiniLM variants gained 0.15625 mean Recall@5, with different outcomes on individual questions. All 56 service tests passed. The 22 held-out questions still await independent adjudication. [Per-question differences and grouped intervals](benchmarks/tier1-development.md#paired-development-comparisons)

The visual scorer now reports review coverage by parent model and counts distinct geometry families. The frozen worksheet has three public parent models from three families and two taxa. Each contributes six views, one source-image question and 102 of the 306 eligible question/view pairs. No completed visual review has arrived. All 57 service tests passed. At the 2:40 p.m. Eastern continuation, check the review folder for human decisions before scoring. [Independent review and scoring](../services/ml/evaluation/README.md)

### December 6 · development comparison of rank-fusion constants

The 2:40 p.m. check found no returned text or visual review. On the frozen development split, lowering the fusion constant from 60 to 10 improved top-five recall on one of 16 positive-target questions for each encoder. The other 15 tied, and each grouped interval included zero. A constant of 100 tied 60 on all 16 for both metrics. Each encoder returned the same citations and abstentions across all 18 Ask questions at every setting. The app retains 60. Two processes reproduced the full results. [Measurements and per-query differences](benchmarks/tier1-development.md#comparing-rank-fusion-constants)

The live **Search evidence** client accepted all 96 cards across 16 development queries. On its 136-record index, 11/13 scientific questions returned a labeled source in the first five, compared with 10/13 on the 88-record benchmark. All three name lookups found the expected name first. On the app corpus, constants 10, 60 and 100 tied on top-five recall for all 16 questions. The independent factual-support and visual judgments remain pending. [App and benchmark comparison](benchmarks/tier1-development.md#what-the-atlas-displays)

The Python suite passed all 58 tests and lint passed. The production atlas passed all 22 Chromium cases in 58.7 seconds with one worker and zero retries. The next run is scheduled for Sunday, December 6 at **7:45 p.m. Eastern**, after the five-hour reset at 7:40 p.m. Check for the two named DinoWiki reviewer exports in the worktree or the browser’s Downloads folder. Use a finalized independent review for held-out scoring. Preserve the 7% five-hour and 2% weekly reserves.

The live hybrid search showed the source description for 48/48 verbatim PBDB type-specimen fields within its six cards. Wrapping the same values in a natural-language question reduced that to 42/48. Keyword search ranked the expected source first in all 48 cases for each wording. For example, the hybrid question about `CM 84` omitted Diplodocus entirely. At the next run, compare preserving exact catalog identifiers with the existing hybrid ranking on these public fields. Check ordinary words, ambiguous identifiers and the frozen development questions before choosing a change. The original 22 held-out questions stay sealed. [Lookup experiment](benchmarks/tier1-development.md#can-readers-find-a-specimen-record-by-its-catalog-entry)

### December 6 · exact specimen lookup

Hybrid evidence search now gives first position to one unambiguous primary catalog match from the frozen supplementary source when it passes the search filters. Query tests cover partial identifiers, conflicting matches, shared identifiers, free text and mode boundaries. The restarted local service ranked the expected PBDB description first on 48/48 bare fields and 48/48 specimen questions, including all six previous omissions. The live expanded retrieval benchmark, both single-method lookup comparisons and the calibrated Ask development results reproduced exactly. Independent human review of the held-out text and visual matches is pending. [Before and after results](benchmarks/tier1-development.md#can-readers-find-a-specimen-record-by-its-catalog-entry)

All 59 Python service tests, 88 atlas tests and 22 production Chromium cases passed. Chromium exercised the full `CM 84` question and checked the first card’s taxon, catalog value and review status. Lint passed.

### December 6 · visual review precheck

A separate AI reviewer inspected the 18 verified views and judged all 306 eligible pairs with ranks hidden. The review and provisional scores are saved under `services/ml/.artifacts/ai-review/`. Ten pairs remain uncertain in this pass. The original human worksheets and both frozen text splits were verified against their source snapshots. The next check can proceed with human scoring when independently completed exports arrive. Keep the advisory out of the human worksheet and keep the 22 held-out questions sealed for that review.

### December 6 · plain-language atlas questions

Menu search now uses a local species index for place, time, diet and group questions. The 50 species have 61 selected fossil-site records, each linked to a Paleobiology Database occurrence and its publication. These are examples of documented sites. A blank result describes coverage in this atlas. A collection attributed only to a genus, or to a different species from the same genus, cannot supply a location for a species. The ordinary search works with the discovery service offline. The right-hand panel uses the same facts for four expandable questions. The separate paper and dossier tools are available under **Research tools**.

The Africa case includes *Kentrosaurus aethiopicus* at Tendaguru in Tanzania, *Spinosaurus aegyptiacus* at sites in Egypt and Morocco, and *Suchomimus tenerensis* at Gadoufaoua in Niger. The Tübingen museum identifies the Tanzanian fossil and its formation, and the Niger expedition describes the diet of Suchomimus. [Tübingen collection](https://www.emuseum.uni-tuebingen.de/objects/38745/kentrosaurus-aethiopicus-reptilia-dinosauria-stegosaurida) · [Spinosaurus specimen and localities](https://doi.org/10.1126/science.1258750) · [University of Chicago expedition](https://paulsereno.uchicago.edu/expeditions/niger_1997/)

A separate live lookup returned the same accepted species and country for all 61 occurrence IDs across the 50 profiles. The three African results include rounded ages and direct sources. Dinosaur names in ARK can be research leads, but the game publishes fictional entries, including *Spinosaurus aquareliga*. Atlas records use the fossil literature and public collection data. [ARK creature dossiers](https://ark.wiki.gg/wiki/Dossiers/Dossier_Texts/Creature_Dossiers) · [Studio Wildcard’s fan content guidelines](https://survivetheark.com/index.php?/fan_content_guidelines/)

The production build passed lint, 128 unit and component tests, content and asset validation, and all 24 Chromium tests with zero retries. An HTTP check found all four questions inside the right panel on 50/50 species pages. Chrome displayed the three expected Africa results with four linked localities. These checks measure the specified cases and source matches.

### December 7 · everyday questions in the live search menu

Before changing the app, 11 of 21 new questions passed a browser check against predetermined fossil-site IDs and answer details. Seven of 15 questions with positive results passed. Neither of the two questions with no catalog match received a scoped zero. All four unsupported questions received an abstention. Nine failures were unnecessary abstentions. The tenth concerned the age of the Spinosaurus finds in Egypt and Morocco. The side panel now identifies the dated sites. Search also understands more everyday wording for places and food, and recognizes countries with no selected sites. The Baryonyx diet answer uses the Natural History Museum’s food list. [Museum record](https://www.nhm.ac.uk/discover/dino-directory/baryonyx.html) · [Browser cases and separate confirmation set](../tests/e2e/reader-questions.spec.ts)

After correction the original 21 cases and all 10 separate confirmation cases passed through the production menu. The confirmation set contained seven positive answers, one scoped zero, and two unsupported questions. These are authored examples checked against sources. The original independent research-review benchmark remains separate.


### December 7 · sources for the 48 catalog profiles

All 48 accepted species and classifications, all 57 selected fossil occurrences on those profiles, and all 48 museum genus guides were checked. Five full catalog time spans extend beyond the period of the displayed sites. Two Argentine species have conflicting Early and Late Cretaceous estimates. Search and the side panel now label those differences and link the evidence for each answer. Genus- and group-based diet estimates are qualified, with species-specific evidence where available. [Sources and results for each species](profile-source-audit.md)

The two interfaces agreed on all 144 time, diet and group answers and their source links in the running app. The production build passed all validators, 133 unit and component tests, and all 27 Chromium tests with zero retries.
