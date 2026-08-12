# DinoWiki

DinoWiki is the working name for an evidence-based dinosaur reconstruction atlas. It combines a broad searchable taxonomic index with claim-level scientific evidence and a viewer that activates only when a reconstruction asset has passed review.

The current foundation includes:

- 50 searchable dinosaur taxa, including common-name and misspelling aliases.
- An evidence-backed *Tyrannosaurus rex* dossier with ten classified reconstruction claims and ten primary or institutional references.
- Honest `index_only`, `research_available`, and `reconstruction_available` publication states.
- A lazy Three.js viewer with an official Field Museum SUE mounted full-cast evidence layer, manifest-derived controls, and an explicit non-model placeholder for the unapproved life exterior.
- 50 statically generated taxon routes, a methodology page, keyboard-tested search, reduced-motion support, and automated accessibility checks.

> The atlas foundation is functional; reviewed life-reconstruction assets are produced and approved in a separate pipeline.

No current page claims that a generated mesh is scientifically approved. The T. rex record is intentionally `research_available`: its scientific brief is present, while its reviewed 3D reconstruction is still in production.

## Prerequisites

- Node.js 24 or newer. This checkout is verified on Node.js 25.
- npm.
- Chromium installed through Playwright for browser verification.

Blender, an NVIDIA GPU, and a 3D generation model are **not** required to run or develop the atlas. Those belong to the separate asset-production workflow. The optional remote fallback uses a user-authenticated Tripo account; no provider credential belongs in this repository.

## Start the atlas

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. The atlas workspace is intentionally desktop-only at widths below 1024 px; the scientific methodology page remains readable at narrow widths.

## Verification commands

```bash
npm run lint
npm test
npm run content:validate
npm run assets:validate
npm run build
npx playwright install chromium
npm run test:e2e
npm audit --audit-level=high
```

`npm run check` runs lint, unit/component tests, both validators, and the production build. Playwright is separate because it requires a local browser runtime and loopback server.

## Project map

```text
app/                         Next.js routes and global visual system
components/atlas/            Desktop workspace shell
components/search/           Keyboard-accessible taxon search dialog
components/research/         Claim-level evidence and references
components/specimen/         Lazy Three.js runtime and honest fallbacks
data/taxa/index.json         Searchable taxonomic index
data/taxa/records/           Reviewed scientific dossiers
data/references/             Structured bibliography
lib/content/                 Zod contracts and typed repository
lib/search/                  Normalization and deterministic ranking
lib/specimen/                Viewer capability gates
scripts/                     Content and asset release validators
production/                  Auditable briefs, inputs, candidates, reviews, and publication gates
tests/                       Unit, component, and Playwright suites
docs/superpowers/            Approved design and implementation plan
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
3. Add bibliography entries to `data/references/references.json`.
4. Create a versioned taxon dossier in `data/taxa/records/`.
5. Classify every visual claim, state uncertainty, and attach source IDs.
6. Run `npm run content:validate`.
7. Keep the record `research_available` until a reviewed asset manifest passes every publication gate.

The repository validator rejects duplicate taxa, unresolved references, mismatched publication states, orphaned sources, and broken claim links.

## Reconstruction asset gates

A life reconstruction is never generated at page-view time. Assets are produced offline so the generator can be replaced without changing the atlas.

Before a record can become `reconstruction_available`, its exterior must have:

- A GLB file under `public/specimens/`.
- A source URL, license, attribution, and SHA-256 digest.
- A reconstruction brief with source-backed anatomical decisions.
- `reviewedAgainstBrief: true` after human visual comparison.
- Valid color variants linked to evidence claims.
- Valid hotspot-to-claim links.

A skeleton control appears only when a separately licensed skeleton exists and declares `alignedToExterior: true`. Viewer controls are derived from the validated manifest; unavailable assets never produce inert or misleading buttons.

Generated geometry is treated as a draft. It must be corrected for silhouette, proportions, joints, integument, claws, teeth, and soft tissues before publication. A visually impressive render does not raise a claim’s evidence class.

## Current boundary and next phases

The atlas now includes the completed local feasibility portion of the flagship pilot: controlled reference inputs, audited TripoSR and Apple-native TRELLIS.2 attempts, a deterministic Blender anatomy scaffold, the separate SUE evidence scan, and a fail-closed publication decision. None of those drafts has passed the scientific life-reconstruction gate.

The next phases are:

1. **Flagship reconstruction completion** — authenticate the pinned remote multiview fallback or sculpt the deterministic scaffold, audit and correct the strongest result, confirm output licensing, obtain qualified scientific visual review, optimize the GLB, and publish it through the manifest gates.
2. **Launch collection expansion** — repeat the proven workflow for the other 15 priority species and add compatible aligned skeleton assets when licensing permits.
3. **Later interaction phase** — add full behavior animation only after static anatomy, rigging, and motion claims have their own evidence review.

The long-term catalog can grow beyond the current 50-entry index without weakening these gates.
