# How a question reaches its evidence

> Historical experiment notes. See the [current export](../../README.md) for available inputs, features and package versions.

This note describes the discovery workflow and retrieval experiments as of December 6, 2026.

The atlas has 50 taxon pages. Two have reviewed dossiers. Typing a name runs the browser’s deterministic name and alias search immediately. Selecting a discovery action sends the question to the local Python service. Each action has its own eligible sources. [Search dialog](../../components/search/SearchDialog.tsx) · [Service routes](../../services/ml/dinowiki_ml/main.py)

| Action | What it searches | What a result can show |
| --- | --- | --- |
| Search evidence | 50 names, 16 reviewed claims, 22 dossier fields and 48 supplementary descriptions | A taxon or a specific source record, with its review status |
| Ask DinoWiki | Claims and fields from the two reviewed dossiers | A verbatim answer with the source and any competing interpretation, or an abstention |
| Search papers | 75 admitted passages from five licensed papers in the December 5, 2026 freeze | An unreviewed excerpt, the article and its exact location |
| Search views | 18 local views of three models by default | Similar views with their asset role, attribution and license |

## Selecting context and checking a citation

For the public question **“Did horns prove combat?”**, the default service returned the Triceratops claim `triceratops-horn-use`. The response contained two segments, the reviewed statement and its competing interpretation. Both cited the same claim. The displayed medium confidence comes from the dossier. [Answer selection](../../services/ml/dinowiki_ml/answers.py) · [Source resolution and quote checking](../../services/ml/dinowiki_ml/evidence.py)

Ask identifies an explicitly named taxon when present, strips general question wording and ranks eligible claims and fields for the remaining topic. BM25 scores matching terms. MiniLM supplies cosine similarity. Reciprocal rank fusion combines their ranked lists. Ask takes up to five candidates, considers their topic overlap and relative cosine scores, and selects at most one record. Each returned quote must occur in that record’s statement or competing interpretation after normalizing case and whitespace. An extractive segment must itself equal the quote. In one earlier BGE comparison, a genuine Triceratops quote was attached to a tyrannosaur question. That quote passed mechanical verification and failed the question. This is why the evaluation scores target selection and asks a reviewer to judge support. [Ranking implementation](../../services/ml/dinowiki_ml/retrieval.py) · [Development failure and calibration](../benchmarks/tier1-answer-calibration.md)

For **“What is known about Velociraptor skin?”**, the same service returned `insufficient_evidence`, zero answer segments and one closest record, the Velociraptor name entry. Selecting it lets the reader see what the atlas contains. The extractive path is the one available in the app. An experimental local generator omitted a competing interpretation in a smoke test. [Generator experiment](../benchmarks/generator-smoke.json)

## Choosing the size of a paper passage

For **“Triceratops tooth wear”**, the first MiniLM hybrid result pointed to the Erickson dentition paper, section `sec8`, paragraph 1, characters 0 through 647. The end offset of 648 is exclusive. These addresses let the service check a snippet against its source after the paper has been divided into different-sized passages. The client also checks the excerpt hash before displaying it. [Passage ingestion](../../services/ml/dinowiki_ml/paper_passages.py) · [Browser checks](../../lib/discovery/client.ts)

We tested 90- and 180-token limits against eight provisional answer spans. Six of eight spans fit inside one 90-token passage and all eight fit at 180. Both hybrid methods found the full span in their first five results for 2/8 questions at 90 tokens and 4/8 at 180. That result informed the 180-token setting. It also shows how locating the correct paper can still leave a reader without the full evidence. [Chunking experiment](../benchmarks/paper-chunk-size.md)

## Reading the measurements

The atlas evaluation keeps all paraphrases of a target together. The split contains 21 development questions and 22 held-out questions. The development set has 13 scientific questions, three name lookups and five unsupported or ambiguous questions. For a question with two target locators, retrieving one in the top five earns one hit and 0.5 recall. Reciprocal rank gives the first match at rank two a score of 0.5. The mean uses only the queries eligible for that metric. The calibrated MiniLM service cited an expected source for 10/13 scientific questions and abstained correctly on 5/5 unsupported or ambiguous questions. These labels were AI-authored. Independent adjudication and final held-out scoring are pending. [Metric definitions](../../services/ml/evaluation/metrics.py) · [Review workflow](../../services/ml/evaluation/README.md)

For **“Is there physical evidence of an adult tyrannosaur's outer covering?”**, the development label points to `trex-scaled-skin`. BM25 placed it sixth and MiniLM cosine placed it first. Recall@5 rose from 0 to 1. Reciprocal rank at 10 rose from 1/6 to 1, a difference of about 0.833. The evaluator repeats that subtraction on each eligible question and counts the wins, ties and losses. When estimating an interval for the mean difference, it resamples whole groups so paraphrases of one target stay together. [All 16 paired comparisons](../benchmarks/tier1-development.md#paired-development-comparisons)

The visual experiment uses OpenCLIP’s paired text and image encoders in a separate 512-dimensional space. Asking for the SUE mount returned five SUE views. Searching for neighbors of an existing image can use its saved vector even when the text encoder is absent. Excluding the whole SUE model family also removes a production copy of the same geometry. Since SUE is the only public T. rex model here, this leaves zero eligible public same-taxon matches. The blinded worksheet covers 306 eligible question/view pairs. Human judgments of anatomy and viewing angle are still pending. [Images, roles and rights](../ml-visual-corpus.md) · [Measured visual diagnostics](../benchmarks/visual-diagnostics.md)
