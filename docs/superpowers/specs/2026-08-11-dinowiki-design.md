# DinoWiki: Evidence-Based Dinosaur Atlas Design

**Status:** Approved  
**Date:** 2026-08-11  
**Working name:** DinoWiki (temporary; the final naming exercise is deliberately deferred)

## 1. Product intent

DinoWiki is a desktop-first interactive atlas for scientifically curious adults. A user searches for a dinosaur, studies a high-quality three-dimensional life reconstruction, and reads the evidence behind that reconstruction in a persistent research panel.

The product's central promise is not that generative AI can guess what extinct animals looked like. The promise is that each published reconstruction is traceable to a versioned scientific dossier. AI may accelerate asset production, but it is never treated as a scientific source or as the final reviewer.

Version one launches with 16 deeply researched dinosaurs while allowing users to search a broader index. Species without a completed reconstruction still receive an informational record and a clear "3D reconstruction coming soon" state. This creates an honest path toward eventual coverage of every scientifically recognized dinosaur without representing unfinished or generated work as authoritative.

## 2. Audience and experience principles

The primary audience is adults, dinosaur enthusiasts, and scientifically curious users. The experience should feel like an elegant natural-history collection rather than a children's game or a conventional software dashboard.

The visual direction takes high-level inspiration from thebuggeddev's specimen-first educational work: a dominant interactive object, restrained editorial typography, purposeful motion, direct manipulation, and dense information that remains calm and legible. DinoWiki must have its own prehistoric identity and must not copy a particular project, layout, or source implementation.

Principles:

- Put the animal first. The 3D specimen is the dominant surface.
- Explain what is known, inferred, disputed, or unknown.
- Prefer legibility and scientific context over gamification.
- Use motion to communicate life and spatial relationships, not as decoration.
- Never hide uncertainty behind polished rendering.
- Keep the first release focused: no accounts, comments, CMS, downloads, mobile layout, or social features.

## 3. Version-one collection

The initial collection contains:

1. *Tyrannosaurus rex*
2. *Triceratops horridus*
3. *Velociraptor mongoliensis*
4. *Deinonychus antirrhopus*
5. *Spinosaurus aegyptiacus*
6. *Dilophosaurus wetherilli*
7. *Allosaurus fragilis*
8. *Carnotaurus sastrei*
9. *Stegosaurus stenops*
10. *Ankylosaurus magniventris*
11. *Parasaurolophus walkeri*
12. *Edmontosaurus annectens*
13. *Brachiosaurus altithorax*
14. *Diplodocus carnegii*
15. *Microraptor gui*
16. *Yutyrannus huali*

This set deliberately spans major clades, body plans, scales, integument types, fossil completeness, and reconstruction controversies. The implementation pipeline is validated on three internal flagship records before being repeated across all 16. A release is not called version one until all 16 meet the publication gates.

## 4. Primary interface

### 4.1 Atlas shell

The application is a desktop-only, full-viewport experience with three persistent regions:

- A compact top bar containing the temporary wordmark, global search, collection progress, and an about/methodology entry.
- A large 3D stage occupying the left and center of the viewport.
- A fixed research panel on the right, with independent scrolling and anchored section navigation.

Selecting a search result changes the specimen, camera framing, environmental palette, hotspots, and research record as one coherent transition. The URL identifies the selected taxon so records are linkable and browser navigation behaves normally.

### 4.2 Search

Search covers the broader dinosaur index, not only completed 3D assets. It supports scientific names, common names, and normalized aliases or historical spellings where those can be represented responsibly.

Each result communicates one of three states:

- **Reconstruction available:** reviewed exterior model and full dossier.
- **Research record available:** information and citations exist; the 3D reconstruction is pending.
- **Index entry:** accepted or historically relevant name with minimal taxonomic context and an explicit incomplete state.

Invalid, dubious, or synonymized taxa are not silently removed. Their status and currently accepted relationship are explained.

### 4.3 Specimen viewer

Published life reconstructions support:

- Drag to rotate.
- Wheel or trackpad zoom.
- Reset camera.
- Auto-rotate.
- Named anatomical hotspots.
- Up to three evidence-compatible color variants.
- Exterior/skeleton switching where a suitable skeleton model is available and licensed for this use.
- A consistent scale reference.
- Subtle idle motion: breathing, blinking where anatomically appropriate, restrained feather or soft-tissue movement, and weight shifting.

Walking, feeding, hunting, and other full behavioral animations are explicitly deferred to a later phase. They require a separate evidence and motion-review process and must not be smuggled into version one as decorative loops.

If a skeleton cannot be sourced, aligned, and licensed responsibly, the interface omits the toggle and explains the limitation. It never substitutes an unrelated generic skeleton.

### 4.4 Research panel

The panel contains:

- Scientific and common names.
- Taxonomic status and classification.
- Geological period, stage, and age range.
- Geographic distribution and relevant formations.
- Diet and feeding evidence.
- Estimated length, mass, and height as ranges rather than false precision.
- Discovery and naming history.
- Fossil completeness and significant specimens.
- Posture, locomotion, hands, feet, tail, integument, and soft-tissue reasoning.
- Color evidence and the rationale for each displayed variant.
- Important disputes and alternative interpretations.
- A trait-by-trait reconstruction rationale.
- Primary references, museum sources, and stable identifiers where available.
- Record version and last-reviewed date.

The panel distinguishes concise overview text from the deeper reconstruction rationale so a user can scan first and investigate further without leaving the specimen.

## 5. Scientific evidence model

Each consequential reconstruction claim is a structured record rather than an untraceable paragraph. A claim contains:

- A stable claim identifier.
- The anatomical or informational topic.
- A concise claim.
- Evidence class: `direct`, `phylogenetic_inference`, `biomechanical_inference`, `plausible`, or `disputed`.
- Confidence: `high`, `medium`, or `low`.
- One or more references.
- An optional explanation of competing interpretations.
- The date reviewed.

The visible interface translates these fields into plain language. Confidence is never represented by color alone.

### 5.1 Source hierarchy

Sources are prioritized as follows:

1. Peer-reviewed primary literature and formal specimen descriptions.
2. Museum collection records, digitized specimens, and institutional reconstructions.
3. Paleobiology Database records for taxonomy, occurrences, intervals, and bibliography discovery.
4. Scholarly syntheses and reputable institutional educational material.
5. Wikidata or Wikipedia for identifiers, aliases, and initial orientation only.

Wikipedia is not used as the final authority for a disputed anatomical or behavioral claim. Automatically discovered recent papers enter a research queue; they do not automatically rewrite published claims.

### 5.2 Versioned records

Version one stores typed, version-controlled records in the repository. This gives every content change a reviewable diff and keeps the application deployable without a database or CMS.

The data layer separates:

- Taxon identity and aliases.
- General biological facts.
- Reconstruction claims.
- References.
- Viewer configuration.
- Asset provenance and licensing.
- Publication status.

The schema is designed so a later editorial service or CMS can replace filesystem storage without changing viewer components.

## 6. Reconstruction and asset pipeline

The selected production strategy is an evidence-first hybrid pipeline.

### 6.1 Stages

1. **Research dossier:** assemble the specimen basis, measurements, skeletal references, integument evidence, phylogenetic bracket, controversies, and citations.
2. **Reconstruction brief:** convert the dossier into explicit visual constraints covering proportions, pose, digits, claws, skull geometry, tail, soft tissue, integument distribution, and permitted color variation.
3. **Controlled reference views:** create consistent side, front, rear, and three-quarter visual references that satisfy the brief.
4. **Initial mesh:** run an interchangeable image-to-3D generator. The first pilot prioritizes free Apple-compatible tools; CUDA TRELLIS.2 or a paid service remains a fallback, not a hard dependency.
5. **Blender correction:** repair anatomy, silhouette, symmetry where appropriate, topology, UVs, material response, rigging, and deformation.
6. **Scientific comparison:** evaluate the model against every visual constraint and record deviations.
7. **Web optimization:** export GLB, compress geometry and textures, create preview imagery, and enforce performance budgets.
8. **Publication gate:** validate the asset, citations, provenance, license, viewer configuration, and dossier version together.

### 6.2 Replaceable generator boundary

The web application never calls a 3D generator at runtime. Generation is an offline production tool behind a simple contract: reference inputs in, candidate GLB out. This prevents CUDA, vendor pricing, rate limits, or model churn from becoming application dependencies.

The current development machine is an Apple Silicon Mac with 16 GB unified memory. Original TRELLIS.2 requires Linux and an NVIDIA GPU with at least 24 GB VRAM, so it is not the local default. The first pilot evaluates quantized Apple-compatible options such as Modly-supported pipelines, Hunyuan3D MLX, or Pixal3D's Apple port. Their quality and licensing must be verified before adoption. Blender remains the manual correction and final-export tool.

If the free local pilot cannot preserve anatomy or complete reliably, a remote GPU or modest paid generation service may produce the candidate mesh. Scientific review and Blender correction remain identical, so switching generators does not weaken the evidence contract.

### 6.3 Color variants

Each completed species may expose up to three variants. Variants change only traits not contradicted by evidence. Where fossil pigment or pattern evidence exists, the directly supported interpretation is clearly distinguished. Otherwise, variants are labeled plausible rather than accurate and their ecological or phylogenetic rationale is recorded.

### 6.4 Asset provenance

Every mesh, texture, scan, and derived asset records:

- Creator or institution.
- Source URL or persistent identifier.
- License and required attribution.
- Whether modification is permitted.
- Date acquired.
- Transformations performed.
- Relationship to the displayed reconstruction.

Museum availability does not imply permission. A skeleton toggle is published only after its specific asset license is compatible.

## 7. Technical architecture

### 7.1 Application stack

- TypeScript.
- React with Next.js for routing, metadata, and static delivery.
- Tailwind CSS for the design system and responsive primitives, even though version one targets desktop.
- Three.js for the specimen renderer and direct control of loading, materials, animation, hotspots, and camera transitions.
- GSAP for restrained interface and camera-adjacent choreography where CSS or the render loop is insufficient.
- Static typed content records and prebuilt search data.
- GLB/glTF assets with compressed geometry and web-friendly textures.

The system does not require authentication, a database, server-side AI, or user-generated content in version one.

### 7.2 Module boundaries

- **Atlas shell:** navigation, layout, routing, and global state.
- **Search index:** query normalization, ranking, aliases, and status display.
- **Taxon repository:** typed read interface over versioned content files.
- **Specimen viewer:** Three.js scene lifecycle, camera, lighting, loaders, controls, and fallback states.
- **Reconstruction modes:** exterior, color variants, optional skeleton, and hotspot configuration.
- **Research panel:** overview, evidence sections, citations, and record metadata.
- **Asset manifest:** URLs, hashes, budgets, provenance, licenses, and capabilities.
- **Validation tools:** schema checks, reference integrity, asset validation, and content-policy gates.

Each boundary has a narrow typed interface so the content store, renderer internals, and future CMS can evolve independently.

### 7.3 Loading and failure behavior

- Load a lightweight specimen preview before the full model.
- Show deterministic progress for geometry and textures.
- Cancel or ignore stale loads when users change taxa quickly.
- Preserve the research panel if a 3D asset fails.
- Provide a clear WebGL capability message instead of a blank canvas.
- Fall back from animation to a static model when reduced motion is requested.
- Isolate optional skeleton and color-variant failures from the primary exterior model.

## 8. Performance and accessibility

Initial budgets are enforced per published asset and refined after the flagship pilot:

- A bounded triangle count appropriate to a hero desktop specimen.
- Compressed GLB delivery.
- Texture dimensions and total transfer size recorded in the manifest.
- Lazy loading for optional skeletons and alternate color textures.
- No continuous high-cost effects that do not improve comprehension.

The interface supports keyboard search, keyboard-accessible controls, visible focus, semantic panel structure, non-color confidence labels, reduced motion, sufficient contrast, and text alternatives for the primary specimen and hotspots. Direct 3D manipulation is supplemented by named camera controls rather than being the only navigation path.

## 9. Verification strategy

### 9.1 Automated application checks

- Unit tests for search normalization and ranking.
- Schema validation for every taxon, claim, reference, and asset manifest.
- Reference and identifier integrity checks.
- Tests for route generation and unsupported-species states.
- Viewer lifecycle tests for switching taxa and disposing Three.js resources.
- End-to-end tests for search, selection, panel navigation, variants, skeleton availability, and failure fallbacks.
- Accessibility checks for the application shell and panel.
- Production build verification.

### 9.2 Asset checks

- glTF validation.
- Geometry and texture budget enforcement.
- Missing-texture and material checks.
- Animation and rig sanity checks.
- Provenance and license completeness.
- Visual comparison against the approved reconstruction brief.

Automated checks validate consistency and software behavior; they do not certify paleontological accuracy. That remains a documented evidence-review step.

## 10. Delivery sequence

1. Establish the application, data schemas, scientific claim model, validation tools, and original visual system.
2. Build a broad searchable catalog with clear reconstruction-status states.
3. Complete one flagship end-to-end, including the free Apple-local generator pilot and Blender workflow.
4. Complete two additional flagship species representing different body plans and integument.
5. Review performance budgets and revise the asset pipeline based on measured results.
6. Produce and integrate the remaining 13 launch reconstructions.
7. Run the full scientific, provenance, accessibility, performance, and browser verification gates.
8. Release version one only when all 16 records and models pass.

## 11. Deferred roadmap

The following are recorded but excluded from version one:

- Walking, feeding, hunting, social, and other behavioral animation.
- Mobile and tablet layouts.
- User accounts, bookmarks, notes, and collections.
- Public model downloads.
- Community review and correction workflows.
- A research CMS or automated paper-ingestion queue.
- Runtime or user-triggered 3D generation.
- Coverage beyond the initial 16, followed by progressive expansion toward every recognized dinosaur.
- Final naming and brand identity.

## 12. Success criteria

Version one succeeds when:

- All 16 launch species have an evidence-backed dossier and reviewed life reconstruction.
- Search clearly distinguishes complete, research-only, and index-only records.
- Every consequential visible trait can be traced to a classified claim and source.
- Unknown coloration and disputed anatomy are labeled honestly.
- The primary 3D experience is smooth on the target desktop hardware and fails gracefully.
- Skeleton mode appears only where a compatible, aligned, licensed asset exists.
- The application passes its schema, build, interaction, accessibility, asset, provenance, and citation checks.
- No product copy implies that generated output alone is scientifically accurate.

