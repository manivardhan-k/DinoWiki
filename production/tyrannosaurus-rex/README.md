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
