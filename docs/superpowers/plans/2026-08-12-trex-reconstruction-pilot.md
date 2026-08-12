# T. rex Reconstruction Pilot Implementation Plan

> **Status:** Approved for autonomous execution from the existing DinoWiki product design.

**Goal:** Produce and evaluate a scientifically constrained *Tyrannosaurus rex* life-reconstruction candidate, prove a repeatable offline asset pipeline, and publish only if every scientific, legal, and technical gate is satisfied.

**Architecture:** Version-controlled production records define the visual constraints, reference-image provenance, generator run, Blender transformations, audit results, and publication decision. Generators remain local/offline adapters. A candidate GLB cannot enter `public/specimens/` or change the taxon to `reconstruction_available` until the production validator sees a passing anatomy review, compatible license, final digest, and human scientific approval.

**Selected stack:** Blender 5.2 LTS; built-in image generation for a controlled draft reference; MIT-licensed TRELLIS.2 weights through the Apple-compatible Modly GGUF extension; MIT-licensed TripoSR as a baseline fallback; Next.js/Three.js for the atlas.

**Rejected production option:** Hunyuan3D 2.1. Its community license restricts use and display of outputs in the EU, UK, and South Korea, which is incompatible with a globally accessible atlas.

---

## Task 1: Add typed production records and fail-closed validation

**Files:**

- Create: `lib/reconstruction/schemas.ts`
- Create: `lib/reconstruction/repository.ts`
- Create: `scripts/validate-production.ts`
- Create: `tests/reconstruction/schemas.test.ts`
- Modify: `package.json`

Define schemas for a reconstruction brief, reference input, generator run, transformation ledger, anatomy review, license review, performance audit, and publication decision. A `publishable` decision requires all mandatory constraints to pass, a compatible output license, a human reviewer identity, a non-placeholder final GLB digest, and the dossier version used by the brief.

Add `npm run production:validate`. Start with failing tests for missing source links, generated images mislabeled as evidence, prohibited generator licenses, absent human review, and a publishable record without a final artifact.

## Task 2: Create the T. rex reconstruction brief

**Files:**

- Create: `production/tyrannosaurus-rex/brief.json`
- Create: `production/tyrannosaurus-rex/README.md`
- Modify: `data/references/references.json`
- Modify: `data/taxa/records/tyrannosaurus-rex.json`

Translate the dossier into auditable visual constraints for silhouette, posture, skull, oral tissues, neck, torso, tail, arms, hands, hindlimbs, feet, integument, and color. Add current peer-reviewed context where it changes or qualifies the reconstruction. Keep color explicitly plausible and keep unresolved traits visible as uncertainty rather than selecting dramatic defaults.

## Task 3: Preserve and audit controlled reference views

**Files:**

- Add: `production/tyrannosaurus-rex/references/trex-reference-v1.png`
- Create: `production/tyrannosaurus-rex/references/trex-reference-v1.json`
- Create: `production/tyrannosaurus-rex/reviews/reference-v1-review.json`

Record the exact prompt, generation method, digest, and intended role. The generated image is a pipeline input, never scientific evidence. Score it constraint by constraint and list required mesh corrections before generation.

## Task 4: Build a reproducible local generator benchmark

**Files:**

- Create: `scripts/reconstruction/run-generator.mjs`
- Create: `scripts/reconstruction/inspect-glb.mjs`
- Create: `production/tyrannosaurus-rex/benchmarks/benchmark.json`
- Modify: `.gitignore`
- Modify: `package.json`

Support generator adapters through one contract: input image, seed, model identifier, model revision, license URL, output path, elapsed time, peak memory when available, and logs. Keep weights and third-party repositories under ignored `.local-tools/` storage. Inspect output GLBs for mesh count, triangles, materials, textures, bounds, animation, and file size.

Run order:

1. TRELLIS.2 GGUF Q4/Q5 at the lowest viable preset through Modly.
2. TripoSR baseline if TRELLIS cannot complete within 16 GB memory.
3. Record a blocked result and recommend a free remote GPU before considering a paid service.

## Task 5: Produce a controlled Blender correction file

**Files:**

- Create: `scripts/reconstruction/blender-audit.py`
- Create: `scripts/reconstruction/blender-export.py`
- Create when a candidate exists: `production/tyrannosaurus-rex/candidates/trex-pilot.blend`
- Create: `production/tyrannosaurus-rex/reviews/candidate-review.json`

Import the best candidate, normalize scale to the brief, name major parts, identify non-manifold geometry, and create repeatable audit renders. Correct silhouette and anatomy against the brief before texture polish. Record every transformation. Do not infer approval from visual appeal.

## Task 6: Optimize and integrate only after the publication gate

**Files:**

- Create only after approval: `public/specimens/tyrannosaurus-rex/exterior.glb`
- Modify only after approval: `data/taxa/records/tyrannosaurus-rex.json`
- Modify: `scripts/validate-assets.ts`
- Modify: `tests/specimen/capabilities.test.ts`
- Modify: `tests/e2e/atlas.spec.ts`

Enforce the web budget, hash the final file, render it in the real Three.js viewer, run accessibility/browser checks, and keep `research_available` unless a qualified human scientific review is recorded. If review is pending, ship the complete production packet and candidate preview without making the public accuracy claim.

## Verification matrix

Run after every logical tranche and once on the merged result:

```bash
npm run lint
npm test
npm run content:validate
npm run assets:validate
npm run production:validate
npm run build
npm run test:e2e
npm audit --audit-level=high
```

