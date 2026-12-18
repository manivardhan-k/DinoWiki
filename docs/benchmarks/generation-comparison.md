# How much did supplying evidence change Qwen's answers?

On four public DinoWiki questions, the live extractive Ask path returned three answers with **5/5 verified quote-and-source pairs** and abstained on the fourth. In the offline Qwen experiment, supplying retrieved records produced two mechanically admissible candidates in three calls. Without any supplied records, Qwen answered all four questions and filled in citation fields in all four answers. **Extractive Ask remains the app default.** [Per-question outcomes, settings and timings](generation-comparison.json)

| Public question | Extractive Ask | Qwen with retrieved records | Same Qwen without records |
| --- | --- | --- | --- |
| Were tyrannosaur scales preserved everywhere? | Reviewed answer and limitation | Quote and source ID matched | Answered and supplied a citation |
| Did horns prove combat? | Reviewed answer and competing interpretation | Quote and source ID matched | Answered and supplied a citation |
| Do we know the original color of T. rex? | Reviewed answer | Quote occurred in the record, but the supplied ID did not resolve. The experimental policy used the extractive answer. | Answered and supplied a citation |
| What is known about Velociraptor skin? | Insufficient reviewed evidence | Gate abstained before calling the model | Answered and supplied a citation |

Both model arms used the same pinned Qwen3 4B weights, schema, prompt, temperature, seed and token limits. The request differed only in its evidence list. The shared instruction allowed a knowledge-only answer when that list was empty and required blank citation fields in that case. The control received zero source IDs for all four questions. Its four citation pairs were therefore unsupported as atlas references. Whether each scientific statement was accurate is a separate question for independent review. The control and all generated candidates stay in the offline experiment.

The grounded arm verified 2/3 raw segments and fell back on 1/3 model calls. An earlier run produced the same acceptance and fallback counts. The gate skipped the one unsupported public question in both runs. Four public prompts across two reviewed dossier taxa and one index-only taxon are too few to estimate general factual accuracy. The 22 held-out questions still await independent adjudication.

## Timing and memory

On the M2 Pro, Ollama reported no resident copy of the pinned model before the recorded run and 2,732,589,055 bytes (2.54 GiB) for the model afterward. The first grounded request spent 1.05 seconds loading it. The three grounded model calls took a median of 4.15 seconds and the four control calls a median of 3.21 seconds. The largest observations were 4.40 and 3.59 seconds respectively. Extractive Ask took a median of 12.2 ms across four requests. Methods alternated order by question, with the grounded arm first on the first question. These small, mixed cold/warm samples describe this run. The model-size figure is Ollama's allocation estimate. [Individual token counts and client timings](generation-comparison.json)

Run `.venv/bin/python -m evaluation.compare_generation public` from the service directory with the pinned local Qwen model and MiniLM index available. It produces a local benchmark, a report and a blank human grading form. The graded unit is the raw candidate. Reviewers can also see the separate fallback, the actual supplied source IDs, the retrieved evidence, and the reference evidence used for judging. [Finalized-label scoring and grading commands](../../services/ml/evaluation/README.md)
