# DinoWiki

**An interactive dinosaur atlas that shows where an answer came from.** Explore a reconstruction, open the fossil evidence behind it, or ask a question in plain English. DinoWiki keeps estimates tied to the animal, specimen or study they describe.

[Run locally](#run-locally) · [Architecture](docs/architecture.md) · [Experiments and results](docs/experiments.md) · [Reproduce the checks](docs/local-release.md) · [Model credits](data/asset-provenance.json)

![Tyrannosaurus rex in DinoWiki, with a rotatable life illustration and a note explaining which skin features remain speculative](docs/images/specimen.png)

*Museum edition · 31 December 2026. The [T. rex illustration](https://grab3d.com/models/creatures/realistic-t-rex/) comes from Grab3D under CC0. [View the same model as a point cloud](docs/images/points.png).*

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

## Museum edition polish

- Ask shows one estimate with a direct source link for a single measurement question. Evidence lookup is automatic, and comparison questions keep the values needed to make the comparison.
- Section links scroll smoothly, page changes use a short fade, and both follow the system’s reduced-motion preference. Methodology sections use tighter spacing, and the Record details panel has padding around its text.
- The collection restores the search, filters and grid or list view when you go Back. On phones, the search form shows a labeled **Ask** button.
- Model pages show the opening illustration while the interactive view loads. The illustration stays visible if the model fails to load.

## How it works

The Next.js and TypeScript app handles navigation, catalog filters and Three.js rendering. A local FastAPI service combines BM25 keyword search with MiniLM embeddings on CPU. It retrieves evidence, selects facts or quotations and checks citations before the browser displays them. The default reader runs without a generative model or paid API key.

For eligible gaps, the reader searches its SQLite cache before contacting the Natural History Museum, Paleobiology Database, Europe PMC or Wikipedia. Those services may receive a name and topic keywords. Saved research stays separate from the reviewed catalog.

[Follow a question through the system](docs/architecture.md) · [Inspect the paper sources](docs/ml-paper-access.md) · [Review the species audit](docs/profile-source-audit.md)

## What the tests showed

| Evaluation | Result | What it measures |
| --- | --- | --- |
| [Current profile replay](docs/benchmarks/profile-coverage.json) | 550/550 source checks passed · 250/250 phrasing pairs matched | Agreement with stored evidence on fixed question forms across 50 species |
| [Earlier held-out reader test](docs/benchmarks/reader-v2.md#december-16-consolidation) | 4/6 complete · 3/5 useful mixed answers · 5/5 correct declines | Performance on 16 unfamiliar questions before public lookup was added |
| [Interface freeze](docs/local-release.md#interface-freeze) | 272 frontend and 88 Chromium tests passed. Production build and lint passed. | Live Ask, citations, page navigation, reduced motion and all 25 model pages |
| [Original museum checkpoint](docs/local-release.md) | 359 Python tests passed | Reader behavior and evidence validation at the original freeze |

The biggest gain came from fixing evidence selection and filling gaps in the index. Length coverage rose from 43 to 50 species and mass coverage from 37 to 50. The broader tests still exposed missed paraphrases and incomplete answers. The [experiment log](docs/experiments.md) covers alternatives, setbacks, timings and evaluation limits.

## Run locally

Use Node.js 24 or newer and npm. The recorded build used Node.js 26.10.0. From the project root run

```sh
npm ci
npm run dev
```

Open [the atlas](http://localhost:3000) or [the model gallery](http://localhost:3000/models). This runs the collection, basic catalog search and viewer. A WebGL-capable browser is needed for interactive models.

**For the full reader**, stop the dev server before building. Follow [Prepare and test the reader](services/ml/README.md#prepare-and-test-the-reader) with uv and Python 3.12. First setup downloads two encoders and the pinned paper inputs. Once provisioned, start the two processes in separate terminals from the project root.

```sh
# Terminal 1
cd services/ml
uv run --locked uvicorn dinowiki_ml.main:app --host 127.0.0.1 --port 8765
```

```sh
# Terminal 2, after npm run check has built the app
npm run start -- --hostname 127.0.0.1 --port 3000
```

Check [reader health](http://127.0.0.1:8765/health). The catalog and literature indexes should report `ready`. [Verification commands and troubleshooting](docs/local-release.md)

## Limits and attribution

- The benchmark checks agreement with sources. No independent expert has certified the answers or the reconstructions. Some illustrations use AI-generated geometry or textures.
- Automatic pages can be sparse or put a relevant sentence under the wrong heading. Irritator also has [handwritten, cited notes](services/ml/sources/research-notes.json). First-time public searches depend on network access and source availability.
- This frozen edition is a local application. Saved pages belong to the reader installation. It has no multi-user hosting or account system.

Original code and documentation use the [MIT license](LICENSE). The 25 interactive assets include 19 CC BY 4.0 and six CC0 models. Keep the [asset credits and changes](docs/asset-provenance.md) and [third-party notices](THIRD_PARTY_LICENSES.md) with redistributed material. The [release notes](docs/local-release.md) flag a separate legacy artwork review before public distribution.
