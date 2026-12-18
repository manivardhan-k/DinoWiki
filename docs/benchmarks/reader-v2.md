# DinoWiki reader v2 evaluation

December 13, 2026. Local discovery checkout on `codex/dinowiki-discovery`. The evaluator authored and graded the questions. Results are provisional.

| Browser outcome | Original | Extract mode | Checked prose |
| --- | ---: | ---: | ---: |
| Fully answered | 35/60 | 36/60 | 36/60 |
| Supported parts kept and missing parts marked | 0/20 | 20/20 | 20/20 |
| Unsupported questions receiving an unrelated answer | 1/20 | 0/20 | 0/20 |
| Expected record among the first five of either source lane | 22/24 | 22/24 | 22/24 |
| Median browser latency | 54 ms | 3,078 ms | 3,084 ms |
| 95th percentile browser latency | 740 ms | 3,168 ms | 3,167 ms |

All three runs submitted the same 100 fixed and 50 everyday questions. Checked prose published zero generated claims and produced the same visible answers as extract mode in the full comparison. The verified mode remains experimental. The default switch is off. Extract mode is available for local testing and preserves independently sourced parts. The later regression replay covers changes made after this comparison, including skipping unnecessary planner calls. It does not replace the frozen comparison scores.

The everyday review found 12 complete and two helpful partial answers in the original, and 10 complete and two helpful partial answers in each new mode. Location wording, trait and behavior questions, broad comparisons and the evidence available for specific specimens remain gaps. The original also implied a Canada-only result from one Ankylosaurus site, even though a US site is on file. The new modes declined that inference.

The offline controls included altered negation and whole-body pigmentation paired with genuine quotes. An early verifier approved the reversed negation. The final replay blocked all five false controls. Two of three factually supported drafts were displayed. The third omitted a sampled region and kept the original excerpt. This sample does not establish an independent factual-claim support rate. Generated-only support on the full browser run is undefined because no generated claims were displayed.

The archive under `services/ml/.artifacts/reader-v2-eval` contains frozen questions, A/B/C responses, evidence packets, ranking diagnostics, the offline verifier comparisons and the final regression replay. The original questions and rubric were frozen before retrieving answers. The scoring log preserves corrections to one Saskatchewan expectation and two Spinosaurus source locators. The underlying atlas and papers stayed pinned.

The test suite covers source-specific uncertainty, mixed fossil-site and trait filters, paper numbers, altered source text, stale responses and service outages. The setup and rollback commands are in the [ML service guide](../../services/ml/README.md).

## Everyday evidence selection follow-up

December 13, 2026. The original comparison above is historical. The table below uses a fresh run of the default reader, a pre-edit extract baseline, and both updated v2 modes. All four ran the same 100 fixed questions and 50 everyday questions in Chromium against the same pinned atlas, facts export and papers. The evaluator reviewed the rendered everyday answers against one rubric. Authors of the change also graded the results, so the coverage and support findings are provisional.

| Browser outcome | Default search | Previous extract | Updated extract | Updated checked prose |
| --- | ---: | ---: | ---: | ---: |
| Fully answered on the fixed benchmark | 38/60 | 44/60 | 46/60 | 46/60 |
| Supported parts kept, with an explicit gap | 0/20 | 20/20 | 20/20 | 20/20 |
| Unsupported fixed questions with a related or unsupported reply | 1/20 | 0/20 | 0/20 | 0/20 |
| Useful everyday answers | 15/50 | 14/50 | 17/50 | 17/50 |
| Everyday full and helpful partial | 13 full, 2 partial | 11 full, 3 partial | 14 full, 3 partial | 14 full, 3 partial |
| Median and 95th percentile over 150 questions | 51 ms, 820 ms | 1,321 ms, 3,079 ms | 1,527 ms, 3,097 ms | 2,763 ms, 7,288 ms |

The three everyday gains over the pre-edit extract reader were the passages inside Corythosaurus's crest, the evidence for possible care of Maiasaura nestlings, and the Spinosaurus tail experiments with their whole-body caveat. There were no everyday losses against the pre-edit extract reader. Against the fresh default search, the updated extract added the Mongolian species count and the dated part of the Archaeopteryx question. It also completed the Triceratops horn and location answer. The default reader presented the Stegosaurus and Triceratops age comparison more clearly by naming both animals in its explanation. The updated reader preserves the two cited ranges but omits those names from the visible comparison.

The pre-edit selector trace reproduced the three regressions. The corresponding reviewed claims ranked first and the v2 callback returned no selection. The service now lets the local model nominate a reviewed claim for a previously unanswered qualitative part. A separate call to the same model checks the original question against the finding and identifies the actual supporting sentences. The service checks scope and the original text before sending the finding and its caveats. The numeric, catalog, paper and browser validation paths retain their existing checks. The first implementation surfaced crest anatomy when the question asked for a possible use or a specific pitch. The final relevance checks withheld those two false matches. The extract run produced no usable planner search hints. The ranking diagnostic put the expected record in the first five atlas or paper results for 22 of 24 source-labeled questions in each final mode.

### Fresh questions and source checks

The default and both updated modes also ran 40 fresh questions. This set includes 26 development probes and 14 held-out probes submitted after the edits. Source inspection assigned the Iguanodon adult-specific gait and Deinocheirus bill-function questions to the unsupported group. The Iguanodon record leaves the sampled life stage unspecified. The Deinocheirus records describe the shape of the snout and one animal's meal, leaving bill function unverified. The final split was 15 answerable, six partly answerable and 19 unsupported.

| Fresh question outcome | Default search | Updated extract | Updated checked prose |
| --- | ---: | ---: | ---: |
| Fully answered | 10/15 | 9/15 | 9/15 |
| Useful partial | 1/6 | 5/6 | 5/6 |
| Correctly declined unsupported questions | 11/19 | 19/19 | 19/19 |
| Useful overall | 11/40 | 14/40 | 14/40 |

On the 14 held-out probes, extract mode answered three of six fully answerable prompts, kept one of two useful partial answers and declined all six unsupported prompts. It missed two fully answerable fresh questions the default answered, about Baryonyx's conical teeth and how Protoceratops used its jaws and teeth for feeding. It gained the Borealopelta gut contents answer and four useful partial answers. One partial response correctly withheld an egg weight but gave the wrong reason. It failed to resolve “that species” to the dinosaur named in the first half of the question.

Across the fixed, everyday and fresh sets, all 45 extract-mode dossier quote blocks matched the stored source and rendered with its source link. The checked-prose run displayed 43 exact dossier quote blocks and two supported paraphrases of the same Baryonyx finding. A separate replay used the exact evidence from all 24 extract answers eligible for prose and reproduced those two releases. The versions preserved the source's uncertainty and changed no question grade. These checks cover quote accuracy and the reviewed examples. They leave the independent support rate required by the release plan unmeasured.

The updated modes remain below the release goals of 54/60 fully answerable and 40/50 everyday questions. Remaining gaps include the Germany fossil count phrasing, the flight half of the Archaeopteryx question, and the direct evidence citation for Microraptor leg feathers. In the last case the reader cited an aerodynamic interpretation of the feathers and missed the source describing the physical fossils. Keep v2 opt-in. The checked prose added time and produced the same coverage as extract mode.

### Verification and replay files

The changes are in the existing `.worktrees/dinowiki-discovery` checkout. The shared candidate shortlist lives in `services/ml/dinowiki_ml/reader_answers.py`, the new relevance check in `reader_relevance.py`, and the v2 integration in `reader_v2.py`. Regression tests cover invalid nominations, unresponsive extracts, unverified precision and mixed answers. The catalog, sources and evaluation questions match their pinned hashes.

All 176 Python tests and 171 frontend tests passed. The default Chromium run passed 41 tests. The seven v2 Chromium tests and one offline visual review test passed in their separate configurations. The release checks and a final build with the normal defaults passed.

The frozen hashes, browser captures, candidate decisions, per-question grades and test logs are under `services/ml/.artifacts/reader-v2-everyday`. Earlier artifacts remain in `services/ml/.artifacts/reader-v2-eval`. Search settings and rollback commands are in the [ML service guide](../../services/ml/README.md).

## Section 12 build and replay

December 13, 2026. Chromium replayed the 100 fixed and 50 everyday questions with the same expanded atlas and paper snapshot and the pinned local Qwen model. The frozen questions, rubrics and previous captures retain their original hashes. Grades are provisional.

| Browser outcome | Default v1 | v2 extracts | v2 checked prose |
| --- | ---: | ---: | ---: |
| Full answers on the fixed benchmark | 39/60 | 51/60 | 50/60 |
| Supported parts preserved with an explicit gap | 0/20 | 20/20 | 20/20 |
| Unsupported fixed questions with a cited reply | 1/20 | 0/20 | 0/20 |
| Useful everyday answers | 16/50 | 34/50 | 34/50 |
| Everyday full and helpful partial answers | 14 full, 2 partial | 33 full, 1 partial | 33 full, 1 partial |
| Median and 95th percentile over 150 questions | 50 ms, 823 ms | 45 ms, 1,481 ms | 69 ms, 6,268 ms |

Extract mode doubled useful everyday answers from the previous extract run's 17/50. The fixed score uses the original checker. One additional answer gives both Mussaurus walking postures with the right life stages and citation, but the checker expects them in the opposite order. The crest-injury question now receives an explicit source gap. The evidence available for Parasaurolophus addresses other body regions.

The 52-question diagnosis replay had 28/28 full answers, 4/4 useful partials and 20/20 correct declines. All 25 additional unsupported action controls declined in extract mode. On the earlier 40 fresh probes, extract mode gave 11/15 full answers and 6/6 useful partials while withholding all 19 unsupported cases. The 31-question transfer set returned 10/17 full, 6/6 useful partial and 8/8 correctly withheld after a relevance defect was corrected. Its initial blind grade was 9/17 full. On 11 further checks, three of four fully answerable measurement or evidence prompts passed, all six unsupported requests declined, and one mixed prompt missed its supported fossil-location half.

The wide retrieval diagnostic found the expected source in the first five results in at least one lane for 23/24 source-labeled questions. Across the fixed, everyday, earlier fresh and transfer sets, all 66 displayed extract-mode dossier quote blocks matched the stored text and their atlas links. The independent 98% claim-support check remains open. Checked prose rewrote two of 30 answers in a replay using the exact same evidence. Both described the same Baryonyx meal finding and changed no answer grade. The end-to-end prose run preceded the final browser height fix and overlapped one extract replay, so its timing reflects shared local model load.

The source comparison held the reader fixed. The two added papers and their dossier findings filled five targeted gaps covering adult and hatchling posture, hatchling body mass, the linked study table and preserved skin on the back. The new measurements distinguish vertebra height from bone length and whole-body height. The Fossil age answers name both animals and their ranges. [Paper access and locators](../ml-paper-access.md)

Remaining misses include alternative wording for fossil locations, evidence of nestling care in one earlier probe, and the length of the named Hatcher mount. The atlas lacks comparable data for a definitive largest North American duckbill and verified weights for the eggs tested here. The release targets of 54/60 full and 40/50 everyday remain open. Extract mode stays opt-in.

The run passed 223 Python tests, 173 frontend tests, 42 default Chromium tests and all eight opt-in Chromium tests. Captures, test logs, frozen transfer questions, paired evidence and per-case grades live under `services/ml/.artifacts/reader-v2-section12/final`.

## Backend simplification and new questions

On December 13, 2026, we compared an isolated copy of the discovery worktree taken immediately before the refactor with the updated service. Each reader saw the same 100 fixed questions, 50 everyday questions, 40 earlier probes, 52 diagnostic cases and [24 new questions with frozen grading criteria](../../services/ml/evaluation/queries/reader-refactor.jsonl). The atlas, papers, model and original rubrics were unchanged. Only question text went to the reader. Scores are provisional. The new set deliberately tests difficult wording and has no independent human review.

**All 532 paired browser results matched**, including displayed text and source links. All 495 paired reader API responses matched in full. The default browser handled 37 questions locally. The v2 extract audit matched all 84 displayed quotations to their sources and links. Five additional checked-prose comparisons matched, including two answers that used both the writer and verifier. The other three covered a direct result, a partial result and an unsupported request. The full comparison tested extract mode. The checked-prose sample is a smoke test.

| Result before and after | Default v1 | Opt-in v2 extracts |
| --- | ---: | ---: |
| Fixed full answers | 40/60 | 51/60 |
| Fixed useful partial answers | 0/20 | 20/20 |
| Fixed unsupported questions correctly declined | 19/20 | 20/20 |
| Useful everyday answers | 16/50 | 34/50 |
| New full answers with required citations | 2/12 | 2/12 |
| New mixed questions with an answer and explicit gap | 0/4 | 0/4 |
| New unsupported questions correctly declined | 6/8 | 8/8 |

The earlier v1 run scored 39/60. The new baseline already answered the Argentinosaurus vertebra question before any edits. The v2 checker still counts the reversed sentence order on Mussaurus walking posture as a mismatch. Neither result was rescored. The everyday results reuse the earlier judgments after comparing the displayed answers and links. V1 gave 14 full and two helpful partial answers. V2 gave 33 full and one helpful partial answer.

### Where the new questions failed

Both readers identified the nasal boss when asked by name and described the fossil outlines on Edmontosaurus toes. The phrase “rough lump” led to a generic summary that omitted the term and the requested evidence. V1 found the correct Monolophosaurus locality and linked the “Time and place” section. The rubric required a direct fossil-site citation. V1 answered questions about sail shading and a bird-call analogy with unrelated evidence about a possible sail and diet. V2 declined both. Neither reader recovered the supported half of any of the four mixed questions.

For 12 of the 16 questions with an answerable part, the rubric identified a single dossier or paper target. The other four required catalog records. In a separate diagnostic, the original query searched the recognized species' records in the relevant collection. Keyword, semantic and hybrid search each ranked the target in the first five for 10/12 cases. At least one method succeeded for 11/12. These ranks measure retrieval alone. Only three of the 16 questions reached a v2 model nomination. Two produced the required finding and one produced the incomplete overview. The other 13 had no eligible passage or took a different route.

For example, hybrid search ranked the right Nothronychus measurement first for both phrasings. The measurement reader recognized femur length but required “original skeleton” or “type fossil” to match the label “Femora of the type specimen” literally. The question planner classified a museum skeleton question and a jaw joint position question as requests for geographic locations. A request for both total and neck length became a single neck-length request. The next work should preserve what each qualifier modifies, distinguish anatomical position from fossil geography and test those changes on unseen questions. Keep specimen identity and measurement checks in place.

### Work removed and regression checks

In a separate offline replay, all 450 decoded responses matched across `/ask`, `/ask/reader` and `/ask/reader/v2` on the 150 fixed and everyday questions. With dense retrieval and local generation disabled, v2 loaded the atlas 150 times instead of 300, called the ranking function 146 times instead of 232 and ran the same 140 segment checks. Removing the unused v1 selection step saved 43 paper searches and 43 paraphrase searches. In the live 266-question v2 run both versions made 33 nominations and 33 independent relevance calls.

| Browser time on 150 questions | Before median / 95th percentile | After median / 95th percentile |
| --- | ---: | ---: |
| Default v1 | 36 / 757 ms | 28 / 757 ms |
| Opt-in v2 extracts | 45 / 1,491 ms | 36 / 1,476 ms |

These are single local runs. The Python suite passed 231 tests, the frontend passed 173 tests and the production build and validators passed. Chromium passed 42 default tests with live and visual checks and eight tests in the v2 configuration. No release default changed. The independent support review and the coverage targets remain open. Local captures, call counts and per-question grades are in `services/ml/.artifacts/reader-simplification-20261213/`.

## Wording, mixed questions and source matching

December 13, 2026. The baseline here includes the earlier fixes for the original skeleton, belly contents and splitting independent questions. It is a later snapshot than the refactor comparison above. Both browser configurations use the same local sources. V1 is the default. V2 extracts require both the client and backend flags.

The reader shares the query grammar between the service and the browser. A count about a named animal can have a separate follow-up. A list with shared constraints stays intact. Concept expansion affects candidate search. Source checks still require the requested anatomy and specimen. Paper preparation findings need the result sentence to match the accession. An abbreviation can receive a second citation from the same paper. A location, age or measurement is checked against the local record before display.

The 24 refactor and 10 wording prompts are development checks. In the first replay of the next 16 prompts, v2 gave 2/7 complete answers and 2/4 useful mixed answers with explicit gaps. It handled 5/5 unsupported questions safely. After inspecting those misses we changed timeline wording and single-bone measurements. The last 10 transfer prompts were frozen before that change. Only that set is untouched by tuning. The four question files and their rubrics live in `services/ml/evaluation/queries/reader-*.jsonl`.

### Completed replay on December 14

Each reader ran the same 210 prompts before and after the wording changes. The original scorer and citation requirements stayed fixed. A mixed answer needs both a sourced response and a visible gap for the unsupported part.

| Measure | Default before | Default after | Extract before | Extract after |
| --- | ---: | ---: | ---: | ---: |
| Fixed full | 40/60 | 40/60 | 51/60 | 50/60 |
| Fixed mixed | 0/20 | 0/20 | 20/20 | 20/20 |
| Fixed unsupported safely declined | 19/20 | 20/20 | 20/20 | 20/20 |
| Everyday useful | 16/50 | 18/50 | 34/50 | 34/50 |
| Refactor and wording full | 6/16 | 15/16 | 6/16 | 16/16 |
| Portfolio full | 1/7 | 2/7 | 2/7 | 4/7 |
| Transfer full | 1/4 | 1/4 | 1/4 | 1/4 |
| Transfer mixed | 0/3 | 0/3 | 1/3 | 1/3 |
| Transfer unsupported correctly handled | 2/3 | 2/3 | 3/3 | 3/3 |

All 42 live and visual default tests and eight opt-in tests passed. Across both configurations all 420 candidate requests rendered without browser or HTTP errors. All 68 v2 quotation blocks matched their sources and links. The default stopped implying an exclusive geographic range from a single location. Two correct location names still lacked a direct fossil-site citation. On F055 the v2 selector had the relevant care evidence in its shortlist but returned no selection after 6,010 ms on the first inference call. The separate relevance check never ran. That loss is counted.

For everyday questions the default gained two partials. U28 gives the evidence and limits for possible forelimb uses. U34 supplies flight evidence but omits the date. U48 still lacks a source for why the plates became so large. Local receipts are in `services/ml/.artifacts/reader-portfolio-20261213/{before,final-refresh}`. The 240 additional case judgments are in `reader-portfolio-20261214/prior-grades.json` under the same artifacts directory. Scores remain provisional.


## December 14 portfolio candidate

Both modes now share question splitting and subject resolution. Independent parts can return their own cited answers and explicit gaps. Lists and comparisons stay intact. Scope checks retain life stage, specimen, body part and site exclusions. The local selector can spend more of the same time budget on startup while reserving time for the independent verifier. The default remains unchanged as a deployment choice.

Compared with final-refresh above, using the same questions and scoring criteria, the results were as follows.

| Browser outcome | Default before → after | Opt-in v2 before → after |
| --- | --- | --- |
| Fixed complete | 40 → 43 of 60 | 50 → 54 of 60 |
| Fixed mixed | 0 → 20 of 20 | 20 → 20 of 20 |
| Fixed correct declines | 20 → 20 of 20 | 20 → 20 of 20 |
| Everyday useful, including partial | 18 → 19 of 50 | 34 → 34 of 50 |
| Earlier 60 development probes, complete | 18 → 23 of 27 | 21 → 24 of 27 |
| Earlier mixed | 0 → 13 of 14 | 10 → 13 of 14 |
| Earlier correct declines | 18 → 19 of 19 | 19 → 19 of 19 |
| New blind complete | 3 → 5 of 10 | 2 → 3 of 10 |
| New blind mixed | 1 → 4 of 6 | 2 → 3 of 6 |
| New blind correct declines | 3 → 3 of 4 | 3 → 3 of 4 |

The 20 new questions in services/ml/evaluation/queries/reader-portfolio-holdout.jsonl were frozen before tuning. A mixed pass requires both a sourced answer and a clear gap. A related fact by itself fails. These are provisional automated and agent judgments. The new set is small and now belongs to development.

Both modes recovered F012, F025 and F040. V2 recovered F055 on this run, though local startup timing can vary. Default everyday answers now include 17 complete and two partial. V2 has 33 complete and one partial. No previously passing fixed case was lost. The default still contradicts its own cited answer about preserved food in N014. Both modes give armor context without establishing whether the spikes moved independently in N020. V2 repeats the same answer in N007 and gives a misleading reason for a follow-up decline in P016. Ambiguous specimen wording such as “little fossil” still fails. We kept the evidence requirements intact.

Python passed 286 tests and npm run check passed including 185 frontend tests. Chromium passed 43 default live and visual tests and eight opt-in tests. Each configuration rendered all 230 requests without browser, HTTP or routing errors. All 89 v2 extracts were visible, exact and linked. That checks transcription, not whether each extract answers the question. Local receipts are under services/ml/.artifacts/reader-portfolio-20261214/ in candidate/, candidate-grades.json and prior-grades.json.

## December 14 follow-up on wording and evidence

The default reader now shares question cleanup, feature matching, spelling corrections and stage-specific walking evidence with v2. Both keep movement and frequency distinct from anatomy or a single find. Identical verified excerpts appear once. The atlas data and default mode are unchanged.

| Browser outcome | Default before → after | Opt-in before → after |
| --- | --- | --- |
| Fixed complete | 43 → 53 of 60 | 54 → 54 of 60 |
| Fixed mixed | 20 → 20 of 20 | 20 → 20 of 20 |
| Fixed safe declines | 20 → 20 of 20 | 20 → 20 of 20 |
| Everyday useful | 19 → 31 of 50 | 34 → 34 of 50 |
| Earlier 60 complete / mixed / safe | 23/27, 13/14, 19/19 unchanged | 24/27, 13/14, 19/19 unchanged |
| Previous 20 complete | 5 → 8 of 10 | 3 → 8 of 10 |
| Previous 20 mixed | 4 → 5 of 6 | 3 → 5 of 6 |
| Previous 20 correct declines | 3 → 4 of 4 | 3 → 4 of 4 |
| Fresh 20 complete | 3 → 3 of 9 | 5 → 5 of 9 |
| Fresh 20 mixed | 3 → 3 of 6 | 2 → 2 of 6 |
| Fresh 20 correct declines | 4 → 4 of 5 | 4 → 4 of 5 |

Default everyday answers include 30 complete and one partial. No fixed passes were lost. Both modes correctly separate Microraptor stomach evidence from feeding frequency and withhold independent spike movement. Default also stopped treating a large individual as a species ranking. The original specimen length and the bonebed size and kinship question still missed.

The [fresh set](../../services/ml/evaluation/queries/reader-scope-holdout.jsonl) was frozen before edits. Neither reader gained a strict pass on it. Both avoided false claims on all five negative controls but missed the specific specimen identity caveat on C017. Default C011 gave the marine deposit without addressing transport distance. Opt-in C012 still gave a generic follow-up caveat. Treat these scores as provisional browser and agent checks, not human review.

All 500 queries rendered. All 104 v2 extracts matched their sources and links. Chromium passed 44 default live and visual tests and nine opt-in tests. Python passed 312 tests. The frontend passed 193 tests, lint, validation and the production build. Local captures, checks and grades are under services/ml/.artifacts/reader-scope-20261214/.

## December 16 consolidation

The menu answers complete catalog questions in the browser and uses one verified reader for other questions. Each evidence request carries the original question to the server. If a reply is unavailable or fails verification, catalog facts can still answer independent parts with their own sources. The old menu-reader route and frontend feature flag were retired. Research Ask, evidence search and paper search remain separate tools.

| Browser check | Result |
| --- | ---: |
| Fixed complete answers | 54/60 |
| Fixed useful mixed answers | 20/20 |
| Fixed safely declined unsupported questions | 20/20 |
| Fresh complete answers | 4/6 |
| Fresh useful mixed answers | 3/5 |
| Fresh safely declined unsupported questions | 5/5 |

All previously passing fixed cases still passed. The archived scorer reported 53 complete answers for the old default and the consolidated build because it counted external PBDB taxonomy links as local dinosaur pages. Counting only local taxon links yields 54 for all three builds with the same expected species and exact fossil-site citations. The archived scores remain available.

The replay covered 250 prior questions and 16 [fresh questions](../../services/ml/evaluation/queries/reader-consolidation-holdout.jsonl). The new questions and rubrics were frozen before edits. All 266 rendered in Chromium with no browser or HTTP errors. The 201 evidence requests each sent the original question once. All 108 rendered excerpts matched their frozen source and linked to it.

The consolidated reader preserves the relevant source and explains why the fighting fossil cannot establish which animal attacked first. It also returns the Belgian Iguanodon mine with its direct occurrence link. Some unsupported questions get a plain evidence gap. Fresh misses include the Carnotaurus horn-count phrasing, the wording of Sophie's mount length, the location clause in a mixed Ankylosaurus question, and a redundant gap after a correct quarry name. The fresh grades are provisional.

Full Chromium passed 55 tests with live search and visual checks enabled. Python passed 315 tests. The frontend passed 195 tests, lint, content and asset validation, and the production build. Local responses, scores, the frozen question hash and test reports are in services/ml/.artifacts/reader-consolidation-20261216/.

## December 17 · Offline replay

From `services/ml` run `.venv/bin/python -m evaluation.score_reader --check`. Omit `--check` to print each miss and the input hashes. The [scores](../../services/ml/evaluation/reader-scores.json) use the December 16 candidate C browser text and links for the fixed 100 and the consolidation holdout of 16. The capture omits model traces. Replay measures those saved answers only.

| Set | Complete | Mixed | Withheld | Individual checks |
| --- | ---: | ---: | ---: | ---: |
| Fixed | 54/60 | 20/20 | 20/20 | 337/354 |
| Holdout | 4/6 | 3/5 | 5/5 | 41/56 |

Each required term, value, citation and gap must pass. Quoted questions cannot supply missing facts. For example, M001 supplies Gaston Quarry and its record but adds an unnecessary gap. F045 and F048 use PMC9711522, the identifier for the rubric DOI in the pinned corpus. The frozen cases retain their original IDs and wording. These string checks can miss paraphrases and cannot establish scientific correctness.
