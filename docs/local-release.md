# Museum checkpoint · 31 December 2026

## Interface freeze

The final interface pass passed 272 Vitest tests, 88 Chromium tests with the live local reader, ESLint and the production build. Visual checks used Chromium at 320, 375, 768 and 1440 pixels. They covered the Collection, 3D Models, model credits, Methodology, Ask, dinosaur profiles and the saved Irritator record. The browser suite also verified all 25 model pages, including the fallback illustration when a model fails.

The verification table below records the original museum checkpoint, including its Python run.

[README](../README.md) · [Technical walkthrough](architecture.md) · [Experiment log](experiments.md)

The checkpoint preserves the museum preview as a standalone application. The original checkout has separate history. The source archive includes the app, tests, manifests, public assets, lockfiles, benchmark reports and documentation. It excludes installed packages, generated builds, model weights, downloaded article XML, local search indexes, saved pages and working logs. The archive does not depend on the original checkout.

## Verification commands

Run from the extracted project root with Node.js 24+ and npm. The recorded machine used Node.js 26.10.0, npm 11.19.1, Python 3.12 and uv.

```sh
npm ci
npm run check
./node_modules/.bin/tsc --noEmit
```

The check command creates missing facts, verifies freshness against the tracked digest, runs lint, Vitest, content, asset, ledger and production checks, then builds Next.js with webpack. Stop any dev server using the same build directory first.

Follow [Prepare and test the reader](../services/ml/README.md#prepare-and-test-the-reader) in a second terminal. The first setup downloads the encoders and paper files. It also runs pytest. Start the documented loopback reader and leave it running. Back in the root terminal, leave port 4173 free and run

```sh
curl -fsS http://127.0.0.1:8765/health
./node_modules/.bin/playwright install --only-shell chromium
CI=true DINOWIKI_LIVE_TEST=1 npm run test:e2e -- --reporter=list --retries=0
services/ml/.venv/bin/python scripts/discovery/generate_notices.py --check
```

The full suite uses a production server and one Chromium worker. Running without `DINOWIKI_LIVE_TEST=1` omits the live-reader cases. On Linux the browser installer may need `--with-deps`. The notices check requires uv and production traces.

| Recorded verification | Outcome |
| --- | --- |
| Frontend | 272 tests across 24 files passed. ESLint and TypeScript checks passed. |
| Reader | 359 tests passed. One FastAPI telemetry deprecation warning. |
| Browser | 86 Chromium tests passed with live reader enabled. |
| Build | 61 static pages generated. Production validation and notices check passed. |
| Inventory | 50 active and 4 archived profiles. The ledger validated 25 GLBs, 25 gallery images and 3 fonts. |
| Focused checks | All 50 active routes checked for the expected viewer or evidence-only layout. Saved profile checks included 320, 390, 768, 980 and 1,350 pixel widths. |

The 717 automated tests count the first three rows only. The full suite and production build were recorded during the museum release work. The final saved-page wording and citations also received a focused check against the original saved Irritator record.

## Reproduce the answer evaluations

```sh
# From the project root with the extract reader running on port 8765
python3 docs/benchmarks/profile-coverage.py

# Rescore the earlier saved browser answers offline
(cd services/ml && .venv/bin/python -m evaluation.score_reader --check)
```

The first command makes 550 local requests, checks corpus versions and compares outcomes, evidence blocks and source fields. Compare with [the recorded output](benchmarks/profile-coverage.json). It never invokes the public fallback. The second command reads an [older capture](../services/ml/evaluation/reader-capture.jsonl). It cannot remeasure current behavior. See [evaluation setup](../services/ml/evaluation/README.md) for the original 88-unit experiments.

## Smoke test and recovery

- Visit [the viewer](http://localhost:3000/taxa/tyrannosaurus-rex), rotate the model and switch to **Point cloud**. Visit [Baryonyx](http://localhost:3000/taxa/baryonyx-walkeri) to check an evidence-only route.
- Compare the two questions in the [README](../README.md#one-question-two-scopes). Each should show one estimate and one source link. Check that the first opens the profile’s measurements and the second opens the study.
- For a clean research test, start the service with `DINOWIKI_RESEARCH_DB` pointing to a new SQLite file. Search for a name outside the collection. Decline first, then confirm and reopen the cited page. Provider access can change and new results may differ from previous runs.
- If the reader is unavailable, check `index_status`, `literature_status`, `semantic_ready` and `reader_v2.facts_ready`. Rebuild missing inputs using the service guide. The optional visual index is absent by design. Ollama is optional.
- If a paper receipt fails, retry the download and inspect the discrepancy. Do not replace a pinned digest just to pass validation. After deliberate catalog edits, export facts, review the changed version file and regenerate affected indexes in a working copy.

## Distribution boundary

The original application uses MIT. Model, data, font and dependency terms are recorded separately in the [notices](../THIRD_PARTY_LICENSES.md) and [ledger](../data/asset-provenance.json). A legacy Triceratops render and the browser icon have a [documented provenance review](asset-provenance.md#legacy-artwork) outstanding before public distribution. The public model validator reports zero scientific approvals. Keep personal research databases and provisioned caches private.
