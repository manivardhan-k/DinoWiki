# DinoWiki local discovery service

## Prepare and test the reader

Use CPython 3.12 and uv. From the repository root, first run `npm ci && npm run check` to install the frontend and prepare its verified reader facts. The atlas can run independently. After intentional changes to facts, run `npm run facts:export` at the root. Run `npm run facts:validate` to check freshness without writing.

The full Python suite needs two pinned encoders from Hugging Face and 15 public XML records from [PubMed Central’s OAI-PMH API](https://pmc.ncbi.nlm.nih.gov/tools/oai/). The sixteenth source is the tracked Dataset S1 selection. Start in `services/ml`. If a paper request times out, rerun `.venv/bin/python -m dinowiki_ml.papers fetch` to resume from verified receipts.

The downloader uses `.cache/papers-oai` so older Europe PMC receipts in `.cache/papers` remain untouched. For offline reproduction, use verified `.models/minilm`, `.models/bge` and `.cache/papers-oai` from a provisioned checkout of this version. Keep these directories local. The build checks each raw file against its receipt and reproduces the full pinned XML hash, allowing only the server’s changing OAI response timestamp. Any other difference requires investigation. Never run `freeze` to bypass a mismatch.

```sh
set -e
uv sync --locked
.venv/bin/python -m dinowiki_ml.corpus
.venv/bin/python -m dinowiki_ml.corpus --catalog
for model in minilm bge; do
  .venv/bin/python -m dinowiki_ml.embeddings provision "$model"
  .venv/bin/python -m dinowiki_ml.embeddings build "$model"
  .venv/bin/python -m dinowiki_ml.embeddings build "$model" --catalog
  .venv/bin/python -m dinowiki_ml.embeddings build "$model" --catalog --include-supplementary
done
.venv/bin/python -m dinowiki_ml.papers fetch
.venv/bin/python -m dinowiki_ml.papers verify
.venv/bin/python -m dinowiki_ml.paper_passages build
.venv/bin/python -m dinowiki_ml.embeddings build minilm --literature
.venv/bin/python -m dinowiki_ml.embeddings build bge --literature
uv run --locked pytest
```

Missing required reader fixtures fail the suite. The optional visual index is separate. Start the service from `services/ml` with the following command.

```sh
uv run --locked uvicorn dinowiki_ml.main:app --host 127.0.0.1 --port 8765
```

Open `http://127.0.0.1:8765/health` to inspect the index. `.artifacts/catalog.json` is generated locally. Each source hash covers raw file bytes. The corpus version hashes a UTF-8 manifest with one line per file, sorted by repository-relative path, formatted as a SHA-256 digest, two spaces, the path and a newline. A changed source, modified index, unregistered record or unresolved reference cannot silently supply reviewed evidence.

The `visual` section reports the CLIP index version, indexed view count, PNG integrity and readiness for image-to-image search. A changed image is rehashed on the next request. For text-to-image search, `installed` means the optional packages are present and the model files match their expected sizes. A normal health check leaves the visual encoder unloaded on a fresh process. Request `/health?probe_visual_encoder=true` to verify the pinned model and run a short text encoding. A successful probe reports `ready`. An unavailable text encoder still permits similarity search when the image index and PNGs are intact.

The running service and atlas read the same index, bibliography, two original dossiers and `data/taxa/research-dossiers.json`. `char_start` and `char_end` are Unicode offsets in the rendered source unit. A claim unit consists of its statement and, when present, a newline plus its competing interpretation. Its search text also includes the topic and species. Field locators are JSON Pointers. Dossier-wide references are not attributed to individual fields. Names are navigation records. The [frozen evaluation](evaluation/README.md) retains its original corpus and embeddings.

## Local dense search

After building the catalog manifest, provision the public model weights once. Only the two `provision` commands contact Hugging Face. Each download must match the checkpoint revision and both SHA-256 digests pinned in `dinowiki_ml/embeddings.py`.

```sh
.venv/bin/python -m dinowiki_ml.embeddings provision minilm
.venv/bin/python -m dinowiki_ml.embeddings build minilm --catalog
.venv/bin/python -m dinowiki_ml.embeddings provision bge
.venv/bin/python -m dinowiki_ml.embeddings build bge --catalog
```

MiniLM is the default. It averages token vectors over the attention mask, up to 256 tokens. BGE uses the first token of up to 512 and prepends its retrieval instruction to queries. Both run on ONNX Runtime's CPU provider and normalize 384-dimensional vectors. Dot products give cosine similarity. [MiniLM model card and Apache-2.0 license](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2/tree/1110a243fdf4706b3f48f1d95db1a4f5529b4d41) · [BGE model card and MIT license](https://huggingface.co/BAAI/bge-small-en-v1.5/tree/5c38ec7c405ec4b44b94cc5a9bb96e735b38267a)

Weights and tokenizers live under `.models/<name>/<revision>/`. On a manifest change, rerun the relevant `build` commands. The builder reuses unchanged search-text hashes and atomically replaces `.artifacts/dense-<name>.npz`. The service checks row order, text hashes, corpus version and the vector checksum before serving scores. Builds, tests and queries can run offline after provisioning.

## Supplementary species descriptions

The atlas evidence search includes 48 frozen descriptions alongside the dossiers. Each card identifies its unreviewed status and links to the exact Paleobiology Database record and its CC0 license. The text reports the basis for inherited diet categories. The offline freeze stores the source, retrieval date, license, and SHA-256 of each description. The browser verifies the text and attribution against that freeze.

Hybrid evidence search places a unique match for a primary PBDB catalog identifier first when the record meets the active filters. Try `Which species has the type specimen CM 84?` for the Diplodocus description. The card remains labeled as an unreviewed supplement. [Lookup results](../../docs/benchmarks/tier1-development.md#can-readers-find-a-specimen-record-by-its-catalog-entry)

From `services/ml`, run these commands to rebuild just the expanded indexes after preparing the catalog.

```sh
.venv/bin/python -m dinowiki_ml.embeddings build minilm --catalog --include-supplementary
.venv/bin/python -m dinowiki_ml.embeddings build bge --catalog --include-supplementary
```

The expanded indexes reuse vectors from the current dossier catalog and the frozen descriptions. Run `.venv/bin/python -m dinowiki_ml.supplements` to reproduce `sources/pbdb-descriptions.json` from the checked-in PBDB snapshot. A mismatch makes expanded search unavailable until the source and freeze agree. Query `/health` for supplementary readiness, count and version.

The GUI requests `include_supplementary: true` on `/search/text`. API callers can also select `filters.review_layer = "supplementary"` or request the `description` record type. Ask draws from the published dossier corpus and quotes the source text with its limitations.

## Local paper search

The current paper corpus contains 624 passages from 16 papers.

From `services/ml`, fetch the eligible articles once and verify their local bytes. The paper corpus can then be rebuilt and searched offline with the pinned tokenizers.

```sh
.venv/bin/python -m dinowiki_ml.papers fetch
.venv/bin/python -m dinowiki_ml.papers verify
.venv/bin/python -m dinowiki_ml.paper_passages build
.venv/bin/python -m dinowiki_ml.embeddings build minilm --literature
.venv/bin/python -m dinowiki_ml.embeddings build bge --literature
.venv/bin/python -m dinowiki_ml.paper_passages search "Triceratops tooth wear" --mode hybrid --limit 3
```

Choose `--mode keyword`, `semantic` or `hybrid`. For BGE, add `--model bge`. The output identifies each result as unreviewed, gives the authors and license, and locates the excerpt in its source article. The build checks the tracked freeze before publishing the ignored local text artifact. The `freeze` command records a new version when the source or extraction policy deliberately changes. [Paper audit and inclusion rules](../../docs/ml-paper-access.md)

In the atlas, **Search papers** posts to `/search/text` with `filters.record_types = ["passage"]`. A mixed type filter ranks the selected paper and atlas records together with the same encoder. Health exposes `literature_status`, `literature_records`, `literature_version` and `literature_semantic_ready`. Paper cards and cited answer passages verify exact text hashes in browser Web Crypto. The API uses zero-based character offsets and an exclusive end. The UI displays inclusive one-based positions.

## Answer selection and optional generation experiment

### Atlas search

Names and questions fully supported by the catalog run in the browser. Questions that need research evidence use a single request to `POST /ask/reader/v2`. The browser keeps independently sourced catalog answers available if the service is offline or an evidence reply fails verification.

The server resolves the original question using the [planner](dinowiki_ml/reader_plan.py). The [browser verifier](../../lib/discovery/reader-v2.ts) independently checks the returned clauses, subjects, evidence, quantities and catalog rows. Lists and comparisons stay together. A museum mount needs a matching specimen label and dimension. An ambiguous follow-up about eggs, a hatchling or a skull needs its own evidence.

From the repository root, run `npm run facts:export` after changing the catalog or its search rules. The export is generated locally and `data/taxa/reader-facts-version.json` records its version. The release check and the service verify the export against the current sources. The browser's catalog lookup works from its own bundled records.

A missing paper index returns `source_unavailable` for affected parts. Missing catalog facts use `index_unavailable`. Both prompt a retry, and independent answers remain visible. A completed search can still report `no_supported_value` for an unsupported measurement.

The standard startup command enables extract mode with sourced catalog facts, measurements and excerpts. Set `DINOWIKI_READER_V2=verified` to experiment with checked prose on the same reader.

Each request validates one atlas snapshot and checks the paper index against it. [The shared lookup](dinowiki_ml/reader_answers.py) handles measurements, comparisons and direct findings. For eligible gaps the local `qwen3:4b` model nominates an excerpt and a separate call checks the exact question against the finding. [Evidence validation](dinowiki_ml/evidence.py) checks source eligibility and the quoted text. Catalog lookups, paper measurements and directly supported excerpts work without Ollama. [Reader evaluation](../../docs/benchmarks/reader-v2.md)

The `/health` response lists past successful stages in `reader_v2.completed_stages`. By default `pinned_model_available` is null. Use `/health?probe_reader_model=true` to check the local Ollama tag and digest. Stage readiness requires a matching probe and prior success. Each inference independently checks the same pinned identity as the benchmark before sending evidence. A failed check leaves the extractive path available. The Research tools use the evidence search and research Ask endpoints.

For combined questions, the reader checks fossil-site, age, diet and group filters together with the requested anatomy. The browser displays the checked passages alongside the matching fossil sites. Shared word forms and count rules help with everyday wording. The reader explains gaps when the available evidence cannot support a requested conclusion.

When an atlas dossier cannot answer a question about a named species, both answer endpoints also rank the licensed paper passages. A candidate must name that species and cover the requested terms within the relevant sentence and its immediate context. The local `qwen3:4b` model can select a passage ID from that shortlist. The service returns the verified excerpt with the article, section and paragraph. Name lookup and direct anatomy matches work without a paper index or Ollama.

For measurement questions the service identifies the animal, specimen, measured object, life stage, dimension, side, landmark and study before selecting a value. An egg needs its own measurement. A newborn needs evidence about a hatchling in the measured clause. Unknown qualifiers must match a source field or the service declines the question. Unsupported measurement requests stop before the general passage selector. The service also declines population statistics it cannot compute from the available samples.

Comparisons of two sides or positions on one animal use the same study and individual. The browser checks the label, units, complete ranges and bounds against the original source before calculating conversions, differences, ratios and overlaps. The browser and service share the anatomical and life stage vocabulary in `measurement_terms.json`. [Paper access and table notes](../../docs/ml-paper-access.md)

Ask quotes one topic-matched source and its limitation, identifies the taxon, and abstains when the reader's subject or the evidence is ambiguous. [Development calibration](../../docs/benchmarks/tier1-answer-calibration.md)

For the optional generation experiment, run `uv run --locked python -m evaluation.smoke_generator` with the pinned `qwen3:4b` model installed in a local Ollama runtime. The script checks the model digest and sends only public test questions and retrieved excerpts to loopback. It uses schema-constrained output and the service's ID and quote validator. In the recorded test, one of three generated answers passed mechanical validation and two fell back to extractive evidence. The unsupported fourth question stopped before generation. The validated candidate still misspelled Triceratops in its prose and omitted the competing interpretation. The atlas continues to use the extractive path. [Measured outcomes](../../docs/benchmarks/generator-smoke.json) · [Qwen model card and Apache 2.0 license](https://huggingface.co/Qwen/Qwen3-4B) · [Ollama structured output](https://docs.ollama.com/capabilities/structured-outputs)

## On-demand public research

The default local reader uses the catalog and checked paper indexes first. The preview calls `POST /research/ask` only for an unanswered part of a successfully verified reader response. A failed verification, service outage or ambiguous comparison does not trigger a remote retry. Raw `/ask/reader/v2` responses continue to describe the published corpus. The public source flow is separate.

The research endpoint accepts `{"query":"What did Irritator eat?"}` and optionally a validated atlas subject slug. It looks in a local SQLite FTS5 index, then queries fixed HTTPS sources with the name and selected topic terms. It uses facts from the Natural History Museum Dino Directory and the Paleobiology Database, attributed Wikipedia excerpts with revision links, and CC BY or CC0 abstracts via Europe PMC. The service indexes returned evidence before searching it. Structured fields take priority for simple questions. For passages the retriever requires topic matches and can use the local MiniLM to assist ranking. Missing support and source outages produce separate responses. The local generative writer is never used for these passages.

A bare name search offers a confirmation. `POST /research/pages` requires `{"name":"Irritator","confirmed":true}`. The name must match a museum dinosaur entry or an accepted extinct genus or species within Dinosauria in PBDB. Repeated confirmations return the same route. `GET /research/pages` lists local pages and `GET /research/pages/{slug}` returns the cited record. These records have no media workflow and never modify the reviewed catalog, counts, embeddings, or paper receipts.

Opening a saved page assembles its sections from the indexed evidence. This works for existing databases without another search or migration. New lookups include up to three distinct Paleobiology Database localities and use article headings to guide excerpt selection. Only supported sections appear. Relevant paper and encyclopedia sentences are quoted with numbered references. A record can remain short when few sources cover the animal.

The optional `sources/research-notes.json` file supplies original, cited explanations for exact names, currently Irritator and Irritator challengeri. The reader uses these in place of machine-selected excerpts for the corresponding sections. A matching saved page is still required. New editorial links must pass the reference allowlist in `lib/discovery/research.ts`.

The reader stores passages with source dates and saved page names in `.artifacts/research.sqlite3`. Set `DINOWIKI_RESEARCH_DB` to use a different local file, for example during a smoke test. Queries are not written to this database. Cached results remain available to the same reader after restart and offline. The first fetch requires internet access and may take several seconds. External records can be incomplete, disagree or change after retrieval. Check the dated source for scientific use.

## Verify the running service against the atlas

Start the local service after building the catalog and literature indexes. Run `node --import tsx scripts/discovery/verify-records.ts` from the repository root. It checks local responses against the atlas parsers. The [visual retrieval experiment](../../docs/ml-visual-corpus.md) has no bundled views in this export. The live check reports zero image probes.
