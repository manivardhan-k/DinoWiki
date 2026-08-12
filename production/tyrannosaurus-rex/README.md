# Tyrannosaurus rex production packet

This directory is the auditable source for DinoWiki's flagship life-reconstruction pilot.

- `brief.json` converts the evidence dossier into explicit visual constraints.
- `references/` stores controlled generator inputs and their exact provenance.
- `benchmarks/` records accepted, rejected, failed, and selected generator runs.
- `candidates/` receives draft geometry. A file here is not a published reconstruction.
- `reviews/` records constraint-level comparisons and human scientific review.
- `publication.json` is the fail-closed publication decision.

The generated reference image and all generator outputs are production aids, not paleontological evidence. `publication.json` must remain `draft` or `blocked` until the final GLB, compatible license, web budget, and qualified human scientific review all pass together.

## Pilot result

The 2026-08-12 local benchmark proved that Apple-native TRELLIS.2 shape generation is feasible on this 16 GB machine. TripoSR, two single-image TRELLIS.2 trials, and two experimental two-view trials all completed. The two-view work tested both stochastic and multidiffusion fusion ported from upstream TRELLIS.2 pull request 104. Neither mode recovered countable bilateral hands and feet; multidiffusion also warped the tail and hindquarters. These life-model candidates remain internal and rejected.

A deterministic Blender scaffold now supplies correct, countable bilateral hands and feet, an elevated counterbalancing tail, closed mouth, raised heels, and a neutral pose at 84,636 triangles. It is a sculpting base, not a reviewed reconstruction: its skull, facial surfaces, body transitions, scale layer, and color still fail or await review. Texture and plausible color come only after anatomy-guided sculpt refinement, followed by qualified human scientific review.

The official Field Museum SUE mounted full-cast scan is available in the atlas as a separate, clearly labeled skeletal-evidence model under CC BY-NC 4.0. It is not a life-surface model, does not establish soft tissue or color, and must be replaced or separately licensed before a commercial release.

A whole-mesh bilateral mirror was tested and rejected: mirroring the stronger inferred side duplicated the off-center tail into a fork, while mirroring the weaker side truncated the tail and retained columnar feet. That experiment remained temporary and is not part of the candidate chain.

## Remote-generation fallback

The selected fallback is Tripo H Series multiview-to-model through the pinned official `tripo-cli@0.2.0`. The adapter is deliberately outside the web application: it uploads the registered transparent `trex-reference-v2.png`, generates a consistent four-view turnaround, submits a fixed-seed geometry-only H3.1 task, downloads the expiring result immediately, and leaves all output under ignored `.local-tools/` storage for internal audit. It does not publish or bless the result.

The planned run is recorded in `benchmarks/tripo-h31-multiview-v1-planned.json`. At the 2026-08-12 API rates, the planned two-stage run is estimated at 50 credits: 10 for the turnaround, 20 for untextured H-series multiview geometry, and 20 for detailed geometry. Treat that as a dated estimate and inspect the provider's current task record for actual cost.

Authentication requires a user-owned account and browser approval. Never paste or commit an API key. When the user is available:

1. Run `npx tripo login` and approve the matching browser verification code.
2. Run `npm run tripo:doctor`; authentication, network access, and balance must all pass.
3. Review the account's current output license. API and Studio billing are separate, so Studio's free-plan label is not assumed to govern API output.
4. Inspect the no-spend execution plan with `npm run reconstruct:tripo -- --dry-run`.
5. Run `npm run reconstruct:tripo` once. The script stops if the four canonical views are incomplete and emits the local candidate path only after the geometry task succeeds.
6. Inspect the downloaded preview, GLB, and generated `dinowiki-candidate-receipt.json`. The receipt records input/output digests, task IDs, actual credits, geometry statistics, and an explicit unreviewed/non-publishable state.
7. Promote the receipt into an immutable benchmark record only after confirming the applicable license, then run the existing anatomy and publication gates.

Tripo output is never scientific evidence. It remains an unreviewed production aid until the same constraint review, license review, web-budget checks, and qualified human scientific review required of every other candidate pass.
