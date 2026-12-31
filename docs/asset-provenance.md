# 3D models in the museum preview

The [model catalog](../data/taxa/assets/models.json) lists the interactive views in display order. Each [gallery thumbnail](../public/gallery) comes from the first view for its species. The directory, search results and specimen pages use the same catalog. The [asset ledger](../data/asset-provenance.json) keeps the source, license and SHA-256 for each model and links each thumbnail to its parent GLB.

Models and gallery thumbnails use [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) or [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Each CC BY view lists its creator, original model, license and changes. The credits directory covers gallery images as well. The ledger links to the public Sketchfab record because download links expire. The three font files have separate licenses. Scientific references appear with the claims they support.

## Review and updates

The catalog includes full-body illustrations only where a candidate passed visual review. Other profiles keep their research without a 3D preview. Sketchfab files were checked against their public model records and rendered from multiple angles, including as point clouds. We checked the [Mint](https://mint.gg/free-3d-dinosaur-models) listings and [Grab3D](https://grab3d.com/models/creatures/realistic-t-rex/) license files and compared the SHA-256 digests of the source downloads. Some illustrations use AI-generated models and textures. The ledger records the sources and changes. A visual check of the silhouettes from three angles cannot establish anatomical accuracy. Colours, markings, soft tissues and inferred body parts remain uncertain.

Each 3D profile requires a full-body life illustration. A complete skeletal reconstruction can accompany it. Partial remains, fossil casts and composite cast mounts are excluded.

For a new model, check its individual license and anatomy. Record `coverage` as `whole-body` only after checking the entire animal. Then save the file under its species in `public/specimens`, and record the source and digest. Re-render the gallery image when the first view changes. Retire superseded files and thumbnails from the public directory. Run `npm run assets:validate` and `npm run ledger:validate` to check the catalog against the files served by the preview.

## Legacy artwork

The [earlier homepage image](../app/triceratops.webp) and [browser icon](../app/icon.png) are Blender renders of [Hatcher](https://3d.si.edu/object/3d/triceratops-horridus-marsh-1889%3Ad8c623be-4ebc-11ea-b77f-2e728ce88125), Smithsonian National Museum of Natural History, USNM PAL 500000. This *Triceratops horridus* mount combines casts and reconstructed bones from multiple individuals. The renders use the existing mesh and textures with studio lighting and two camera framings. The museum edition uses a separate life illustration for its interactive Triceratops view.

The earlier DinoWiki catalog lists the source as [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Its visual corpus notes flag the provenance of this specific export for review before publication. The mount GLB is excluded from this edition. Its historical catalog SHA-256 is `f19469a0a9ff03949aa7b3455d3e8d440194470e0d955ec0f811a2c0f92a79c8`.
