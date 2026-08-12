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

The 2026-08-12 local benchmark proved that Apple-native TRELLIS.2 shape generation is feasible on this 16 GB machine: two bounded 512 geometry runs peaked at 8.38 and 8.26 GiB MLX memory. TripoSR also ran on Metal. Neither single-image TRELLIS.2 candidate passed the anatomy gate. A second three-quarter input improved front and head readability but did not recover countable bilateral manual digits, reliable feet, or a clean canonical stance. None of these candidates appears in `public/specimens/` or replaces DinoWiki's explicitly non-reconstruction visualizer.

The next asset phase is multi-view or manually controlled Blender reconstruction, beginning with correct bilateral feet, hands, tail volume, and hidden-side anatomy. Texture and plausible color come only after the silhouette and topology pass, followed by qualified human scientific review.

A whole-mesh bilateral mirror was tested and rejected: mirroring the stronger inferred side duplicated the off-center tail into a fork, while mirroring the weaker side truncated the tail and retained columnar feet. That experiment remained temporary and is not part of the candidate chain.
