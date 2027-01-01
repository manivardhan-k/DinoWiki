# DinoWiki museum edition

[README](../README.md) · [Technical walkthrough](architecture.md) · [Experiment log](experiments.md)

Use `main` for the working application. The tag `museum-ui-2026-12-31` preserves the original freeze. The repository includes source, assets, lockfiles, tests and benchmark reports. Each installation downloads its own model weights and article XML, builds its indexes locally and keeps saved pages in its own database.

## Verification results

The January 1, 2027 check used a clean copy of the project with fresh model and article downloads. The production demo ran on the local machine.

| Check | Result |
| --- | --- |
| Frontend | 272 tests across 24 files passed. ESLint and TypeScript passed. |
| Reader | 363 tests passed with one FastAPI telemetry deprecation warning. |
| Browser | 88 Chromium tests passed against the production build and live reader, including all 25 model pages and the fallback illustration. |
| Build | 61 static pages generated. Content, asset, ledger, production and notice checks passed. |
| Inventory | 50 active and 4 archived profiles. The ledger verified 25 GLBs, 25 gallery images and 3 fonts. |
| Evidence | The client verified 1,341 indexed text records. All 550 profile questions matched their sources and all 250 phrasing pairs agreed. |

The first three rows total **723 tests**. The evidence replay measures agreement with stored sources. The [GitHub workflow](../.github/workflows/verify.yml) runs the application suites on Linux. The replay commands below are separate local checks.

Use `main` for a fresh download. A [PubMed Central metadata update](ml-paper-access.md#dreadnoughtus-archive-metadata) can stop the original tag from rebuilding its paper index. Both the cached and fresh inputs reproduce the same 624 entries on `main`.

Desktop and mobile checks at 1440 × 900 and 390 × 844 covered filtering, rotating T. rex, switching to the point cloud and opening both cited answers. In a fresh database, declining research left the collection unchanged. Confirming Irritator produced a page with seven cited sources. Live results can vary.

## Verification commands

For the app alone, follow [Run locally](../README.md#run-locally). To repeat the tests, start in the project root with Node.js 24+, npm and uv. The local checks used Node.js 26.10.0, npm 11.19.1, Python 3.12.13 and uv 0.11.6.

```sh
npm ci
npm run check
./node_modules/.bin/tsc --noEmit
npm run setup:reader
uv run --directory services/ml --locked pytest
services/ml/.venv/bin/python scripts/discovery/generate_notices.py --check
```

The check command creates missing facts, verifies freshness against the tracked digest, runs lint, Vitest, content, asset, ledger and production checks, then builds Next.js with webpack. Stop any dev server using the same build directory first.

The [reader setup](../services/ml/README.md#prepare-and-test-the-reader) prepares the encoders and paper inputs. In a second terminal, run `npm run demo` from the root and leave it running for the browser and evidence checks.

To reproduce the full browser suite, run Ollama locally with `qwen3:4b` as in the GitHub workflow. Check [reader health with the model probe](http://127.0.0.1:8765/health?probe_reader_model=true) for `reader_v2.pinned_model_available`. Basic lookups and measurements work without Ollama. From the root terminal, leave port 4173 free and run

```sh
curl -fsS http://127.0.0.1:8765/health
./node_modules/.bin/playwright install --only-shell chromium
CI=true DINOWIKI_LIVE_TEST=1 npm run test:e2e -- --reporter=list --retries=0
```

The full suite uses a production server and one Chromium worker. Running without `DINOWIKI_LIVE_TEST=1` omits the live-reader cases. On Linux the browser installer may need `--with-deps`. The notices check requires uv and production traces.

## Reproduce the answer evaluations

```sh
# From the project root with the extract reader running on port 8765
node --import tsx scripts/discovery/verify-records.ts
services/ml/.venv/bin/python docs/benchmarks/profile-coverage.py

# Rescore the earlier saved browser answers offline
(cd services/ml && .venv/bin/python -m evaluation.score_reader --check)
```

The record check sends local searches through the client parsers. The profile replay makes 550 local requests, checks corpus versions and compares outcomes, evidence blocks and source fields. Compare with [the recorded output](benchmarks/profile-coverage.json). Neither check invokes the public fallback. The final command scores an [older capture](../services/ml/evaluation/reader-capture.jsonl). See [evaluation setup](../services/ml/evaluation/README.md) for the original 88-unit experiments.

## Smoke test and recovery

- The demo needs free ports 3000 (atlas) and 8765 (reader). Use **Ctrl+C** in the demo terminal to release both.
- Visit [the viewer](http://127.0.0.1:3000/taxa/tyrannosaurus-rex), rotate the model and switch to **Point cloud**. Visit [Baryonyx](http://127.0.0.1:3000/taxa/baryonyx-walkeri) to check an evidence-only route.
- Compare the two questions in the [README](../README.md#one-question-two-scopes). Each should show one estimate and one source link. Check that the first opens the profile’s measurements and the second opens the study.
- For a clean research test, start the service with `DINOWIKI_RESEARCH_DB` pointing to a new SQLite file. Search for a name outside the collection. Decline first, then confirm and reopen the cited page. Provider access can change and new results may differ from previous runs.
- If the reader is unavailable, check `index_status`, `literature_status`, `semantic_ready` and `reader_v2.facts_ready`. Rerun `npm run setup` to rebuild missing inputs. This preserves the saved pages in `services/ml/.artifacts/research.sqlite3`. The optional visual index is absent by design. Ollama is optional.
- If a paper receipt fails, retry the download and inspect the discrepancy. Do not replace a pinned digest just to pass validation. After deliberate catalog edits, export facts, review the changed version file and regenerate affected indexes in a working copy.

## Distribution boundary

Original code and documentation use MIT. Model, data, font and dependency terms are recorded separately in the [notices](../THIRD_PARTY_LICENSES.md) and [ledger](../data/asset-provenance.json). The current [browser icon](asset-provenance.md#legacy-artwork) is an original DinoWiki monogram. The public model validator reports zero scientific approvals. Keep personal research databases and provisioned caches private.
