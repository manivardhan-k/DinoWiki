# DinoWiki

**A local dinosaur atlas with 50 species, 25 interactive 3D models and a research assistant that cites its sources.** Ask how long a dinosaur was, open the evidence behind the estimate, or rotate a reconstruction to see which features are speculative.

[Run locally](#run-locally) · [Architecture](docs/architecture.md) · [Experiments and results](docs/experiments.md) · [Reproduce the checks](docs/local-release.md) · [Model credits](data/asset-provenance.json)

![Tyrannosaurus rex in DinoWiki, with a rotatable life illustration and a note explaining which skin features remain speculative](docs/images/specimen.png)

*The [T. rex illustration](https://grab3d.com/models/creatures/realistic-t-rex/) comes from Grab3D under CC0. [View the same model as a point cloud](docs/images/points.png).*

## One question, two scopes

The first reader sometimes answered a general size question with a measurement from a specific study. Adding more sources made that ambiguity easier to encounter. The fix was to select the evidence at the scope of the question and keep the original range.

| “How long was T. rex?” | “How long was T. rex in the 2011 study?” |
| --- | --- |
| ![The atlas reports an adult length of about 12–13 m](docs/images/ask.png) | ![The reader returns 11–12 m and links to the named paper](docs/images/study.png) |
| The general question uses the [adult estimate](data/taxa/records/tyrannosaurus-rex.json). | The year narrows the question to the [study sample](https://doi.org/10.1371/journal.pone.0026037). |

Averaging these ranges would lose the distinction. The [measurement reader](services/ml/dinowiki_ml/measurements.py) also distinguishes a body length from the length of an individual bone.

## What you can explore

- **50 active profiles** cover anatomy, age, diet, fossil localities and uncertainties. Four archived records stay outside the active collection.
- **25 interactive life illustrations** support rotation, alternate views and a 3D point cloud. The other 25 profiles open directly to their evidence. Every model has an entry in the [provenance ledger](data/asset-provenance.json).
- **Ask DinoWiki** searches the atlas and a pinned library of 624 passages and data entries from 15 articles and one dataset. Try “What Jurassic dinosaurs had spikes on their tails?” For a size question, follow the source beneath the estimate to see the supporting profile, museum record or study.
- **Saved research** extends the collection locally. Search for `Irritator` and choose **Research dinosaur**. DinoWiki checks the identity, indexes sources and builds a cited page without a model. A question alone never creates a page.

The collection remembers your filters and layout when you go back. Page transitions and scrolling respect reduced motion. Each model has a static illustration that stays visible while the 3D viewer loads or if the download fails.

## How it works

The Next.js and TypeScript app handles navigation, catalog filters and Three.js rendering. A local FastAPI service combines BM25 keyword search with MiniLM embeddings on CPU. It retrieves evidence, selects facts or quotations and checks citations before the browser displays them. Core lookups work without an API key or a language model. When available, a local Qwen3 4B model can help select and check excerpts for harder questions.

For eligible gaps, the reader searches its SQLite cache before contacting the Natural History Museum, Paleobiology Database, Europe PMC or Wikipedia. Those services may receive a name and topic keywords. Saved research stays separate from the reviewed catalog.

[Follow a question through the system](docs/architecture.md) · [Inspect the paper sources](docs/ml-paper-access.md) · [Review the species audit](docs/profile-source-audit.md)

## What the tests showed

| Evaluation | Result | What it measures |
| --- | --- | --- |
| [Current profile replay](docs/benchmarks/profile-coverage.json) | 550/550 source checks passed · 250/250 phrasing pairs matched | Agreement with stored evidence on fixed question forms across 50 species |
| [Earlier held-out reader test](docs/benchmarks/reader-v2.md#december-16-consolidation) | 4/6 complete · 3/5 useful mixed answers · 5/5 correct declines | Performance on 16 unfamiliar questions before public lookup was added |
| [Application checks](docs/local-release.md#verification-results) | 272 frontend, 363 Python and 88 Chromium tests passed | Reader behavior, citations, navigation, accessibility and all 25 model pages |

The biggest gain came from fixing evidence selection and filling gaps in the index. Length coverage rose from 43 to 50 species and mass coverage from 37 to 50. The broader tests still exposed missed paraphrases and incomplete answers. The [experiment log](docs/experiments.md) covers alternatives, setbacks, timings and evaluation limits.

## Run locally

Use the `main` branch with Node.js 24 or newer, npm and [uv](https://docs.astral.sh/uv/getting-started/installation/) on macOS, Linux or WSL. Run these commands from the project root in one terminal. The demo requires no API keys, paid services or Ollama installation.

```sh
npm ci
npm run setup
npm run demo
```

Open [DinoWiki](http://127.0.0.1:3000). Press **Ctrl+C** to stop both services. **On later visits, run just `npm run demo`.**

The first setup uses uv to prepare Python 3.12, downloads two search models and 15 articles, verifies the files and builds the app. Allow a few minutes and an internet connection. If a transfer fails, rerun `npm run setup` to reuse verified downloads. The atlas and indexed answers work offline after setup. Looking up new research requires internet access.

**Quick tour** · Open [T. rex](http://127.0.0.1:3000/taxa/tyrannosaurus-rex), rotate it and switch to **Point cloud**. Try both [length questions](#one-question-two-scopes) in **Ask DinoWiki** and follow their citations. Search for `Irritator` in the collection to try saving a research page.

**Atlas only** · With Node.js and npm, run `npm ci` followed by `npm run dev -- --hostname 127.0.0.1`. The collection, catalog answers and [model gallery](http://127.0.0.1:3000/models) work without Python. Interactive models need WebGL.

[Reader health](http://127.0.0.1:8765/health) · [Verification and troubleshooting](docs/local-release.md) · [Reader setup details](services/ml/README.md#prepare-and-test-the-reader)

## Limits and attribution

- The benchmark checks agreement with sources. No independent expert has certified the answers or the reconstructions. Some illustrations use AI-generated geometry or textures.
- Automatic pages can be sparse or put a relevant sentence under the wrong heading. Irritator also has [handwritten, cited notes](services/ml/sources/research-notes.json). First-time public searches depend on network access and source availability.
- Research pages are stored on the computer running the reader. They do not sync between devices.

Original code and documentation use the [MIT license](LICENSE). The 25 interactive assets include 19 CC BY 4.0 and six CC0 models. Keep the [asset credits and changes](docs/asset-provenance.md) and [third-party notices](THIRD_PARTY_LICENSES.md) with redistributed material.
