# DinoWiki

DinoWiki is a searchable dinosaur atlas with cited research and interactive 3D models. Explore 50 active profiles and four archived records. The [model directory](http://localhost:3000/models) lists the 47 active species with 3D views.

- Search by scientific name or ask a catalog question. Open a research record to see the supporting sources and uncertainty.
- Rotate the *Tyrannosaurus rex* life illustration by Marcel Schanz, adapted by Paleo Sphere. Switch between life and skeletal views for *Carnotaurus sastrei*.
- *Mussaurus patagonicus*, *Psittacosaurus mongoliensis* and *Triceratops horridus* have research records without models.
- The homepage landscape is decorative. No scientific reconstruction has been approved. T. rex remains research-only.

Original code and documentation use the [MIT license](LICENSE). See [third-party credits](THIRD_PARTY_LICENSES.md) and [asset provenance](docs/asset-provenance.md) for the models, fonts, data and dependencies.

## Prerequisites

- Node.js 24 or newer. The local release checks use Node.js 26.
- npm.
- Chromium installed through Playwright for browser verification.
- For the optional local reader and Python suite, install uv and CPython 3.12.

Blender, an NVIDIA GPU, and a 3D generation model are **not** required to run or develop the atlas. Those belong to the separate asset-production workflow. The optional remote fallback uses a user-authenticated Tripo account; no provider credential belongs in this repository.

## Start the atlas

```bash
npm ci
npm run dev
```

Open [the local atlas](http://localhost:3000). On phones, the research record appears below the model.

## Search and Ask

Open **Search dinosaurs**. Enter a name or a question such as “Which dinos are from Africa?” Results give the dinosaur, fossil site, country, period and type. Each profile has a **Questions** section for place, time, diet and group. These answers and name searches work offline. Time, diet and group answers link to their sources. [Species-by-species source check](docs/profile-source-audit.md)

The main search answers catalog questions in the browser. It sends questions that need research evidence to the local discovery service, which returns checked excerpts, measurements, and gaps. It can combine anatomy with place, age, diet, and dinosaur groups. Try “What Jurassic dinosaurs had spikes on their tails?” Open **Research tools** for evidence and paper search controls. [Local service setup](services/ml/README.md)

- **Search evidence** searches names, dossiers, and supplementary Paleobiology Database descriptions. Try `horns and frill` or the specimen identifier `AMNH 2722`.
- **Ask DinoWiki** quotes the dossiers, links to the supporting evidence, and displays competing interpretations. Try `What shows that Velociraptor had forearm feathers?`
- **Search papers** searches 624 unreviewed passages from 16 papers. Try `Triceratops tooth wear`. Each result links to the article and identifies the source section, paragraph, authors and license. The browser checks the excerpt against its frozen SHA-256 digest. [Paper corpus](docs/ml-paper-access.md)

The app uses MiniLM hybrid search for evidence. Before the dossier expansion, the 136-record app index returned an expected source in the first five results for 11 of 13 scientific development questions. The frozen 88-record benchmark returned one for 10 of 13 with the same settings. Those measurements describe the original corpus. [Benchmark results](docs/benchmarks/tier1-development.md#what-the-atlas-displays) · [Reproducing the frozen evaluation](services/ml/evaluation/README.md)

The optional [local reader](services/ml/README.md) downloads paper inputs and encoders separately. The visual retrieval experiment has no bundled renders.

## Verification commands

Run these commands from the repository root in a Bash or Zsh shell.

```bash
npm ci && npm run check
./node_modules/.bin/tsc --noEmit
npm audit
```

From a fresh checkout, `npm run check` creates the missing local `services/ml/.artifacts/reader-facts.json` and verifies it against the tracked version. It then runs ESLint, Vitest, the content, asset, provenance ledger and production validators, and a production build. Run `npm run facts:validate` for a read-only freshness check. After intentional source changes, regenerate with `npm run facts:export` and review the version diff.

### Run all 57 Playwright tests

By default, `npm run test:e2e` skips the 15 cases that need the live reader. For the full suite, finish the production build above and leave port `4173` free. Playwright starts and stops the atlas on that port.

**Terminal 1 — prepare and start the reader.** With uv and CPython 3.12 installed, run `cd services/ml` from the repository root. Run the first [reader setup block](services/ml/README.md#prepare-and-test-the-reader) through `uv run --locked pytest`. The first run downloads the encoders and papers and builds the indexes. Then start the service in that same directory and leave it running.

```bash
uv run --locked uvicorn dinowiki_ml.main:app --host 127.0.0.1 --port 8765
```

**Terminal 2 — run Chromium.** From the repository root, check the reader first. Look for `ready` in `index_status` and `literature_status`, and `true` in `reader_v2.facts_ready`. Then install the headless browser and run the tests.

```bash
curl -fsS http://127.0.0.1:8765/health
./node_modules/.bin/playwright install --only-shell chromium
CI=true DINOWIKI_LIVE_TEST=1 npm run test:e2e -- --reporter=list --retries=0
```

Expect **57 passed** with no skips. `DINOWIKI_LIVE_TEST=1` enables the reader cases. Together with `CI=true`, it selects the production server and one worker. The command disables retries so failures are visible on the first attempt. Stop the reader with Ctrl+C in terminal 1 when finished.

On Linux, add `--with-deps` to the browser install command if system libraries are missing. To match the [hosted workflow](.github/workflows/verify.yml) more closely, start Ollama on `127.0.0.1:11434` and run `ollama pull qwen3:4b` before starting the reader. CI also verifies the model digest and warms both prompts.

[Local release checks and remaining review](docs/local-release.md) · [Asset provenance and distribution review](docs/asset-provenance.md)

## Project map

```text
app/                         Next.js routes and global visual system
components/atlas/            Desktop workspace shell
components/search/           Keyboard-accessible taxon search dialog
components/research/         Claim-level evidence and references
components/specimen/         Lazy Three.js runtime and honest fallbacks
data/taxa/index.json         Searchable taxonomic index
data/taxa/records/           Original two dossiers used in the frozen benchmark
data/taxa/research-dossiers.json  Additional published dossiers and references
data/references/             Structured bibliography
lib/content/                 Zod contracts and typed repository
lib/search/                  Normalization and deterministic ranking
lib/specimen/                Viewer capability gates
scripts/                     Content and asset release validators
tests/                       Unit, component, and Playwright suites
data/asset-provenance.json    Shipped model and font digests
```

## Evidence model

Every reconstruction-relevant claim is labeled as one of:

- `direct`
- `phylogenetic_inference`
- `biomechanical_inference`
- `plausible`
- `disputed`

Claims also carry `high`, `medium`, or `low` confidence, source IDs, and a review date. Competing interpretations are stored alongside the claim rather than hidden in general prose. Color remains explicitly plausible unless taxon- and tissue-relevant pigment evidence exists.

The UI resolves reference IDs in the record’s declared order. Papers prefer DOI destinations; museum, database, and institutional records link to their source pages. Wikipedia can help discover terminology, but it is not used as the final evidentiary source for a reconstruction decision.

## Content workflow

1. Add or update the taxon in `data/taxa/index.json`.
2. Research primary papers, museum specimens, databases, and institutional records.
3. Add bibliography entries and a versioned taxon dossier to `data/taxa/research-dossiers.json`. The live atlas uses a dossier's publication status when it has a matching entry in the taxonomic index.
4. Keep a source for any measurement, age or locality included in the dossier.
5. Classify every visual claim, state uncertainty, and attach source IDs.
6. Run `npm run content:validate`.
7. Rebuild the [discovery catalog](services/ml/README.md) so search and Ask use the updated sources. A record can publish as `research_available` while its models await review.

The repository validator rejects duplicate taxa, unresolved references, mismatched publication states, orphaned sources, and broken claim links.

## Reconstruction and asset checks

The export has no production packet or approved reconstruction. Both the content and production checks validate the catalog with zero approvals. The production check also rejects private input directories. The full packet validator remains available for isolated tests. Generated exteriors require separate scientific and provenance review.

The ledger check compares every public model and bundled font against its SHA-256 and the export policy. Run `services/ml/.venv/bin/python scripts/discovery/generate_notices.py --check` after the production build to compare third-party notices with package metadata and server traces.
