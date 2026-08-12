# DinoWiki Atlas Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a polished, testable desktop atlas foundation with typed scientific records, broad taxon search, an evidence-first research panel, and a model-ready Three.js specimen viewer that never disguises missing or unreviewed assets.

**Architecture:** A Next.js App Router application reads version-controlled taxon records through a narrow repository interface. Search, evidence presentation, and asset capabilities are separate modules; the Three.js viewer accepts only validated asset manifests and otherwise renders an explicit reconstruction-pending state. The first plan ships a complete software vertical slice and a source-backed flagship record, while the uncertain local 3D-generation pilot and the remaining 15 models stay in later, independently testable plans.

**Tech Stack:** Node.js 25, npm, TypeScript, React, Next.js App Router, Tailwind CSS, Three.js, GSAP, Zod, Vitest, Testing Library, Playwright, axe-core, glTF Validator.

## Global Constraints

- DinoWiki is a temporary working name; isolate it in brand configuration and do not encode it into data-model names.
- Version one is desktop-only; show an intentional unsupported-viewport message below 1024 CSS pixels rather than a broken compressed layout.
- The primary audience is adults, dinosaur enthusiasts, and scientifically curious users.
- Every consequential reconstruction claim is classified as `direct`, `phylogenetic_inference`, `biomechanical_inference`, `plausible`, or `disputed`.
- Confidence values are exactly `high`, `medium`, or `low` and are never communicated by color alone.
- Search states are exactly `reconstruction_available`, `research_available`, or `index_only`.
- No accounts, comments, CMS, downloads, mobile layout, social features, runtime AI, or runtime 3D generation.
- Wikipedia and Wikidata may supply identifiers and aliases but never serve as final authority for disputed anatomical or behavioral claims.
- A missing, incompatible, or unreviewed 3D asset must produce an honest pending state, never a generic substitute dinosaur.
- Skeleton mode appears only when its own aligned asset and compatible license are recorded in the manifest.
- Full walking, feeding, hunting, social, and other behavioral animations remain deferred.
- The visual language may take high-level inspiration from specimen-first editorial experiences but must remain an original design and implementation.

---

## File structure

```text
app/
  globals.css                      # Tokens, typography, layout, motion, responsive gate
  layout.tsx                       # Root metadata, fonts, and document shell
  page.tsx                         # Redirects to the flagship taxon route
  methodology/page.tsx             # Evidence classes and publication method
  taxa/[slug]/page.tsx             # Static taxon route and not-found behavior
components/
  atlas/AtlasShell.tsx             # Full-viewport composition and selected taxon wiring
  atlas/DesktopGate.tsx            # Intentional sub-1024px message
  atlas/TopBar.tsx                 # Brand, search trigger, methodology link
  search/SearchDialog.tsx          # Accessible searchable taxon command surface
  research/ResearchPanel.tsx       # Panel composition and anchored sections
  research/EvidenceClaim.tsx       # Confidence and evidence-class presentation
  research/ReferenceList.tsx       # Citations and external identifiers
  specimen/SpecimenViewer.tsx      # React lifecycle wrapper around Three.js runtime
  specimen/ViewerControls.tsx      # Camera, rotation, variant, skeleton controls
  specimen/viewer-runtime.ts       # Renderer, scene, camera, loading, disposal
config/brand.ts                    # Temporary display name and product descriptor
data/taxa/index.json               # Broad, committed search snapshot
data/taxa/records/tyrannosaurus-rex.json
data/references/references.json
lib/content/schemas.ts             # Zod source of truth and exported inferred types
lib/content/repository.ts          # Typed record/index read interface
lib/search/search.ts               # Normalization, scoring, grouping
lib/specimen/capabilities.ts       # Control availability derived from manifest
lib/specimen/types.ts              # Viewer-facing asset types
public/specimens/                  # Reviewed GLBs/previews only; initially empty
scripts/validate-content.ts        # All-record schema and cross-reference validation
scripts/validate-assets.ts         # File, provenance, license, and capability checks
tests/fixtures/taxa.ts             # Complete valid records reused by focused tests
tests/components/                  # jsdom component behavior
tests/content/                     # Schema and repository behavior
tests/search/                      # Ranking and alias behavior
tests/specimen/                    # Capabilities and lifecycle behavior
tests/e2e/atlas.spec.ts            # Browser vertical slice
vitest.config.ts
playwright.config.ts
eslint.config.mjs
```

## Interfaces shared across tasks

```ts
export type PublicationStatus =
  | "reconstruction_available"
  | "research_available"
  | "index_only";

export type EvidenceClass =
  | "direct"
  | "phylogenetic_inference"
  | "biomechanical_inference"
  | "plausible"
  | "disputed";

export type Confidence = "high" | "medium" | "low";

export interface SearchTaxon {
  slug: string;
  scientificName: string;
  commonName: string | null;
  aliases: string[];
  status: PublicationStatus;
  taxonomicStatus: "valid" | "synonym" | "dubious" | "uncertain";
  acceptedSlug: string | null;
}

export interface EvidenceClaim {
  id: string;
  topic: string;
  claim: string;
  evidenceClass: EvidenceClass;
  confidence: Confidence;
  referenceIds: string[];
  competingInterpretation?: string;
  reviewedAt: string;
}

export interface ReferenceRecord {
  id: string;
  type: "paper" | "museum" | "database" | "institutional";
  title: string;
  authors: string[];
  year: number;
  url: string;
  doi?: string;
}

export interface AssetFile {
  id: string;
  url: string;
  format: "glb";
  sha256: string;
  sourceUrl: string;
  license: string;
  attribution: string;
  alignedToExterior?: boolean;
}

export interface ColorVariant {
  id: string;
  label: string;
  textureUrl: string;
  evidenceClaimIds: string[];
}

export interface Hotspot {
  id: string;
  label: string;
  claimId: string;
  nodeName?: string;
  position?: [number, number, number];
}

export interface SpecimenAssetManifest {
  exterior: AssetFile | null;
  skeleton: AssetFile | null;
  colorVariants: ColorVariant[];
  hotspots: Hotspot[];
  reviewedAgainstBrief: boolean;
}

export interface TaxonRecord extends SearchTaxon {
  summary: string;
  classification: string[];
  temporalRange: { minMa: number; maxMa: number; label: string };
  localities: string[];
  diet: string;
  measurements: Array<{ label: string; value: string; confidence: Confidence }>;
  discovery: string;
  fossilBasis: string;
  claims: EvidenceClaim[];
  referenceIds: string[];
  reviewedAt: string;
  recordVersion: string;
  assets: SpecimenAssetManifest;
}

export interface SearchResult extends SearchTaxon {
  matchedOn: "scientificName" | "commonName" | "alias";
  score: number;
}

export interface ValidationIssue {
  path: string;
  code: string;
  message: string;
}

export interface ViewerCapabilities {
  hasReviewedExterior: boolean;
  canShowSkeleton: boolean;
  canChangeColor: boolean;
  hasHotspots: boolean;
}
```

### Task 1: Establish the tested application shell

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `next.config.ts`
- Create: `postcss.config.mjs`
- Create: `eslint.config.mjs`
- Create: `vitest.config.ts`
- Create: `tests/setup.ts`
- Create: `tests/components/root-page.test.tsx`
- Create: `app/layout.tsx`
- Create: `app/page.tsx`
- Create: `app/globals.css`
- Create: `config/brand.ts`

**Interfaces:**
- Consumes: none.
- Produces: `brand.name`, `brand.descriptor`, global CSS tokens, a buildable Next.js application, and a jsdom test harness.

- [ ] **Step 1: Create package metadata and install exact dependency families**

Create `package.json` with these scripts:

```json
{
  "name": "dinowiki-atlas",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",
    "lint": "eslint .",
    "test": "vitest run",
    "test:watch": "vitest",
    "test:e2e": "playwright test",
    "content:validate": "tsx scripts/validate-content.ts",
    "assets:validate": "tsx scripts/validate-assets.ts",
    "check": "npm run lint && npm run test && npm run content:validate && npm run assets:validate && npm run build"
  }
}
```

Run:

```bash
npm install next@latest react@latest react-dom@latest three@latest gsap@latest zod@latest lucide-react@latest
npm install -D typescript@latest @types/node@latest @types/react@latest @types/react-dom@latest @types/three@latest tailwindcss@latest @tailwindcss/postcss@latest eslint@latest eslint-config-next@latest vitest@latest jsdom@latest @testing-library/react@latest @testing-library/jest-dom@latest @testing-library/user-event@latest tsx@latest @playwright/test@latest axe-core@latest
```

Expected: `package-lock.json` records exact versions and `npm audit` reports no unresolved high or critical vulnerabilities.

- [ ] **Step 2: Write the failing root-route test**

```ts
import { beforeEach, expect, it, vi } from "vitest";
import HomePage from "../../app/page";

const redirect = vi.fn();
vi.mock("next/navigation", () => ({ redirect }));

beforeEach(() => redirect.mockClear());

it("opens on the flagship taxon", () => {
  HomePage();
  expect(redirect).toHaveBeenCalledWith("/taxa/tyrannosaurus-rex");
});
```

- [ ] **Step 3: Run the test and verify the red state**

Run: `npm test -- tests/components/root-page.test.tsx`

Expected: FAIL because the application files and redirect do not exist.

- [ ] **Step 4: Implement the minimal application shell and flagship redirect**

Create `config/brand.ts`:

```ts
export const brand = {
  name: "DinoWiki",
  descriptor: "The evidence-based dinosaur reconstruction atlas",
  isWorkingName: true,
} as const;
```

Implement a semantic `app/layout.tsx`, import `app/globals.css`, and make `app/page.tsx` call `redirect("/taxa/tyrannosaurus-rex")`. Define CSS tokens for bone, charcoal, ochre, oxide, moss, ink, and confidence surfaces; do not use neon cyberpunk styling or generic blue-purple gradients. Configure Tailwind 4 with `@import "tailwindcss"`, configure Vitest to load `tests/setup.ts`, and configure ESLint with Next.js core-web-vitals and TypeScript rules.

- [ ] **Step 5: Verify the shell**

Run: `npm test -- tests/components/root-page.test.tsx && npm run build`

Expected: the test passes and Next.js produces a successful production build.

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json tsconfig.json next.config.ts postcss.config.mjs eslint.config.mjs vitest.config.ts tests/setup.ts tests/components/root-page.test.tsx app config
git commit -m "feat: establish tested atlas shell"
```

### Task 2: Define and validate scientific content contracts

**Files:**
- Create: `lib/content/schemas.ts`
- Create: `data/references/references.json`
- Create: `data/taxa/records/tyrannosaurus-rex.json`
- Create: `data/taxa/index.json`
- Create: `tests/fixtures/taxa.ts`
- Create: `tests/content/schemas.test.ts`

**Interfaces:**
- Consumes: the shared interfaces defined above.
- Produces: `searchTaxonSchema`, `taxonRecordSchema`, `referenceRecordSchema`, `assetManifestSchema`, and their inferred TypeScript types.

- [ ] **Step 1: Write schema tests that encode the scientific guardrails**

```ts
import { describe, expect, it } from "vitest";
import { evidenceClaimSchema, taxonRecordSchema } from "../../lib/content/schemas";
import { makeAssetFile, makeValidTaxonRecord } from "../fixtures/taxa";

describe("evidenceClaimSchema", () => {
  it("rejects an unclassified reconstruction claim", () => {
    expect(() => evidenceClaimSchema.parse({
      id: "trex-lips",
      topic: "oral tissues",
      claim: "The teeth were likely covered when the mouth was closed.",
      confidence: "medium",
      referenceIds: ["cullen-2023-theropod-lips"],
      reviewedAt: "2026-08-11"
    })).toThrow();
  });

  it("rejects a reconstruction asset not reviewed against its brief", () => {
    const record = makeValidTaxonRecord();
    record.status = "reconstruction_available";
    record.assets.exterior = makeAssetFile();
    record.assets.reviewedAgainstBrief = false;
    expect(() => taxonRecordSchema.parse(record)).toThrow(/reviewed/i);
  });
});
```

`tests/fixtures/taxa.ts` must export `makeValidTaxonRecord(): TaxonRecord`, `makeAssetFile(): AssetFile`, `trexResearchOnlyFixture`, and `fixtureTaxa`. The valid-record factory includes one direct evidence claim, one paper reference ID, a reviewed exterior asset, no skeleton, and ISO date `2026-08-11`; each test mutates only the field under examination.

- [ ] **Step 2: Run the schema tests and verify the red state**

Run: `npm test -- tests/content/schemas.test.ts`

Expected: FAIL because `lib/content/schemas.ts` does not exist.

- [ ] **Step 3: Implement Zod schemas with cross-field publication rules**

Use enums with the exact Global Constraints values. Add a `superRefine` rule: `reconstruction_available` requires a non-null exterior asset, `reviewedAgainstBrief === true`, at least one claim, and at least one reference. Skeleton assets require a non-empty license, source URL, and `alignedToExterior === true`.

- [ ] **Step 4: Add the first content fixtures**

Create a source-backed *Tyrannosaurus rex* record whose initial status is `research_available` and whose `assets.exterior` is `null`. It must state plainly that the reviewed web reconstruction is pending. Seed its bibliography with these exact records and read the linked sources before translating them into claims:

- Paleobiology Database API taxon lookup: `https://paleobiodb.org/data1.2/taxa/list.json?name=Tyrannosaurus%20rex&show=attr,parent`.
- Cullen et al. (2023), “Theropod dinosaur facial reconstruction and the importance of soft tissues in paleobiology,” DOI `10.1126/science.abo7877`, metadata at `https://pubmed.ncbi.nlm.nih.gov/36996202/`.
- Hutchinson et al. (2011), “A Computational Analysis of Limb and Body Dimensions in Tyrannosaurus rex with Implications for Locomotion, Ontogeny, and Growth,” DOI `10.1371/journal.pone.0026037`, `https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0026037`.
- Smithsonian NMNH specimen USNM PAL 555000, `https://naturalhistory.si.edu/object/nmnhpaleobiology_10250729`, plus the institutional reconstruction context at `https://naturalhistory.si.edu/explore/dinosaurs-fossils/nations-t-rex`.

Do not infer claims from search-result snippets. Use the full source, preserve uncertainty, and avoid the Smithsonian page's unsupported top-speed figure in the structured record.

Create `data/taxa/index.json` with the 16 launch taxa plus at least 32 additional common dinosaur genera. All non-flagship entries begin as `index_only` unless a sourced research record exists. Include common misspellings only as aliases, never as accepted names.

- [ ] **Step 5: Verify valid and invalid records**

Run: `npm test -- tests/content/schemas.test.ts`

Expected: all schema tests pass.

- [ ] **Step 6: Commit**

```bash
git add lib/content/schemas.ts data tests/fixtures/taxa.ts tests/content/schemas.test.ts
git commit -m "feat: define evidence-first content contracts"
```

### Task 3: Add the typed repository and integrity validator

**Files:**
- Create: `lib/content/repository.ts`
- Create: `scripts/validate-content.ts`
- Create: `tests/content/repository.test.ts`

**Interfaces:**
- Consumes: `SearchTaxon`, `TaxonRecord`, `ReferenceRecord`, and their schemas.
- Produces: `listTaxa(): SearchTaxon[]`, `getTaxon(slug: string): TaxonRecord | null`, `getReferences(ids: string[]): ReferenceRecord[]`, and `validateContent(): ValidationIssue[]`.

- [ ] **Step 1: Write failing repository tests**

```ts
it("resolves every taxon reference without silently dropping ids", () => {
  const record = getTaxon("tyrannosaurus-rex");
  expect(record).not.toBeNull();
  const references = getReferences(record!.referenceIds);
  expect(references.map((reference) => reference.id)).toEqual(record!.referenceIds);
});

it("returns null rather than inventing an unknown record", () => {
  expect(getTaxon("not-a-real-taxon")).toBeNull();
});
```

- [ ] **Step 2: Verify the tests fail**

Run: `npm test -- tests/content/repository.test.ts`

Expected: FAIL because the repository functions do not exist.

- [ ] **Step 3: Implement deterministic repository reads**

Import committed JSON, parse it once through Zod, preserve requested reference order, and throw during module initialization if committed content violates schema. `getTaxon` must return `null` for index-only entries without record files.

- [ ] **Step 4: Implement cross-record validation**

`validateContent()` must report duplicate slugs, duplicate scientific names, missing accepted taxa for synonyms, missing claim/reference IDs, orphan references, invalid review dates, and `reconstruction_available` records without valid manifests. The CLI exits nonzero and prints one line per issue.

- [ ] **Step 5: Verify repository and CLI behavior**

Run: `npm test -- tests/content/repository.test.ts && npm run content:validate`

Expected: tests pass and the validator exits 0 with `Content validation passed`.

- [ ] **Step 6: Commit**

```bash
git add lib/content/repository.ts scripts/validate-content.ts tests/content/repository.test.ts
git commit -m "feat: add validated taxon repository"
```

### Task 4: Implement broad, status-aware taxon search

**Files:**
- Create: `lib/search/search.ts`
- Create: `tests/search/search.test.ts`

**Interfaces:**
- Consumes: `SearchTaxon[]` from `listTaxa()`.
- Produces: `searchTaxa(query: string, taxa: SearchTaxon[], limit?: number): SearchResult[]`, where `SearchResult` adds `matchedOn` and numeric `score`.

- [ ] **Step 1: Write ranking and honesty tests**

```ts
it("ranks exact scientific names above aliases and prefixes", () => {
  const results = searchTaxa("Tyrannosaurus rex", fixtureTaxa);
  expect(results[0]).toMatchObject({ slug: "tyrannosaurus-rex", matchedOn: "scientificName" });
});

it("finds common misspellings without presenting them as accepted names", () => {
  const results = searchTaxa("velocirapter", fixtureTaxa);
  expect(results[0].scientificName).toBe("Velociraptor mongoliensis");
  expect(results[0].matchedOn).toBe("alias");
});

it("retains index-only results and their status", () => {
  const results = searchTaxa("Apatosaurus", fixtureTaxa);
  expect(results[0].status).toBe("index_only");
});
```

- [ ] **Step 2: Verify the tests fail**

Run: `npm test -- tests/search/search.test.ts`

Expected: FAIL because `searchTaxa` does not exist.

- [ ] **Step 3: Implement normalization and deterministic scoring**

Normalize Unicode, case, repeated whitespace, punctuation, and diacritics. Score exact scientific/common names first, then exact aliases, word prefixes, general prefixes, and substrings. Break equal scores by publication status and scientific name, but never suppress index-only results.

- [ ] **Step 4: Verify search behavior**

Run: `npm test -- tests/search/search.test.ts`

Expected: all ranking, alias, blank-query, limit, and index-status tests pass.

- [ ] **Step 5: Commit**

```bash
git add lib/search/search.ts tests/search/search.test.ts
git commit -m "feat: add status-aware dinosaur search"
```

### Task 5: Build the accessible atlas shell and search surface

**Files:**
- Create: `components/atlas/DesktopGate.tsx`
- Create: `components/atlas/TopBar.tsx`
- Create: `components/atlas/AtlasShell.tsx`
- Create: `components/search/SearchDialog.tsx`
- Create: `tests/components/search-dialog.test.tsx`
- Modify: `app/globals.css`

**Interfaces:**
- Consumes: `brand`, `listTaxa()`, `searchTaxa()`, and a selected `TaxonRecord | SearchTaxon`.
- Produces: `AtlasShell({ taxon, references })` and an accessible route-changing `SearchDialog`.

- [ ] **Step 1: Write the failing interaction tests**

```tsx
it("announces reconstruction availability and supports keyboard selection", async () => {
  const user = userEvent.setup();
  render(<SearchDialog taxa={fixtureTaxa} open onOpenChange={() => {}} />);
  await user.type(screen.getByRole("combobox", { name: /search dinosaurs/i }), "Apatosaurus");
  const option = screen.getByRole("option", { name: /Apatosaurus.*indexed.*reconstruction pending/i });
  expect(option).toBeVisible();
  await user.keyboard("{Enter}");
  expect(mockRouterPush).toHaveBeenCalledWith("/taxa/apatosaurus");
});
```

- [ ] **Step 2: Verify the tests fail**

Run: `npm test -- tests/components/search-dialog.test.tsx`

Expected: FAIL because the components do not exist.

- [ ] **Step 3: Implement the shell and dialog**

Use a real dialog, labeled combobox, listbox, active-descendant management, Escape dismissal, arrow navigation, Enter selection, and human-readable status text. The desktop gate must preserve document content for assistive technology but visually replace the interface below 1024px with a concise desktop-required explanation.

Implement an original visual system: warm mineral surfaces, an off-center specimen stage, thin archival rules, italic scientific names, compact uppercase metadata, and restrained depth. Do not reproduce Anatomy Atelier's exact composition.

- [ ] **Step 4: Verify interactions and accessibility primitives**

Run: `npm test -- tests/components/search-dialog.test.tsx`

Expected: keyboard, focus, result status, empty state, and route-selection tests pass.

- [ ] **Step 5: Commit**

```bash
git add components/atlas components/search app/globals.css tests/components/search-dialog.test.tsx
git commit -m "feat: build editorial atlas search shell"
```

### Task 6: Render the evidence-first research panel

**Files:**
- Create: `components/research/EvidenceClaim.tsx`
- Create: `components/research/ReferenceList.tsx`
- Create: `components/research/ResearchPanel.tsx`
- Create: `tests/components/research-panel.test.tsx`

**Interfaces:**
- Consumes: `TaxonRecord` and ordered `ReferenceRecord[]`.
- Produces: `ResearchPanel({ taxon, references })` with stable section IDs and evidence-language helpers.

- [ ] **Step 1: Write tests for uncertainty and citation visibility**

```tsx
it("explains confidence and inference in text", () => {
  render(<ResearchPanel taxon={trexFixture} references={referenceFixtures} />);
  expect(screen.getByText("Medium confidence")).toBeVisible();
  expect(screen.getByText("Biomechanical inference")).toBeVisible();
  expect(screen.getByRole("link", { name: /Cullen.*theropod facial tissues/i })).toHaveAttribute("href", expect.stringMatching(/^https:/));
});

it("does not describe plausible coloration as known", () => {
  render(<ResearchPanel taxon={trexFixture} references={referenceFixtures} />);
  expect(screen.getByText(/plausible palette; fossil pigment evidence is not available/i)).toBeVisible();
});
```

- [ ] **Step 2: Verify the tests fail**

Run: `npm test -- tests/components/research-panel.test.tsx`

Expected: FAIL because research components do not exist.

- [ ] **Step 3: Implement the panel sections**

Render overview, key measurements, temporal/geographic range, fossil basis, reconstruction evidence grouped by topic, disputes, discovery, references, and record metadata. Evidence badges include both confidence and evidence class in visible text. External links use safe `rel="noreferrer"`; DOI links use `https://doi.org/`.

- [ ] **Step 4: Verify semantic and content behavior**

Run: `npm test -- tests/components/research-panel.test.tsx`

Expected: all section, evidence-language, citation, and unknown-color tests pass.

- [ ] **Step 5: Commit**

```bash
git add components/research tests/components/research-panel.test.tsx
git commit -m "feat: present sourced reconstruction evidence"
```

### Task 7: Add the model-ready Three.js viewer with honest fallbacks

**Files:**
- Create: `lib/specimen/types.ts`
- Create: `lib/specimen/capabilities.ts`
- Create: `components/specimen/viewer-runtime.ts`
- Create: `components/specimen/SpecimenViewer.tsx`
- Create: `components/specimen/ViewerControls.tsx`
- Create: `scripts/validate-assets.ts`
- Create: `tests/specimen/capabilities.test.ts`
- Create: `tests/components/specimen-viewer.test.tsx`

**Interfaces:**
- Consumes: `SpecimenAssetManifest` and selected `TaxonRecord`.
- Produces: `deriveViewerCapabilities(manifest)`, `createViewerRuntime(canvas, options)`, and `SpecimenViewer({ taxon })`.

- [ ] **Step 1: Write capability tests before WebGL code**

```ts
it("does not expose skeleton mode without an aligned licensed asset", () => {
  const capabilities = deriveViewerCapabilities({
    ...emptyManifest,
    skeleton: null,
  });
  expect(capabilities.canShowSkeleton).toBe(false);
});

it("keeps the primary viewer unavailable for an unreviewed exterior", () => {
  const capabilities = deriveViewerCapabilities({
    ...emptyManifest,
    exterior: exteriorFixture,
    reviewedAgainstBrief: false,
  });
  expect(capabilities.hasReviewedExterior).toBe(false);
});
```

- [ ] **Step 2: Write the pending-state component test**

```tsx
it("explains that research exists while the reviewed model is pending", () => {
  render(<SpecimenViewer taxon={trexResearchOnlyFixture} />);
  expect(screen.getByRole("status")).toHaveTextContent(/research record available/i);
  expect(screen.getByText(/reviewed 3D reconstruction is in production/i)).toBeVisible();
  expect(screen.queryByRole("button", { name: /skeleton/i })).not.toBeInTheDocument();
});
```

- [ ] **Step 3: Run tests and verify the red state**

Run: `npm test -- tests/specimen/capabilities.test.ts tests/components/specimen-viewer.test.tsx`

Expected: FAIL because viewer modules do not exist.

- [ ] **Step 4: Implement capabilities and the pending experience**

Derive every visible control from the validated manifest. The pending state uses a clearly abstract archival contour/point-field treatment rendered with CSS and SVG, labeled as a placeholder visualization—not a dinosaur reconstruction.

- [ ] **Step 5: Implement the Three.js runtime boundary**

`createViewerRuntime` owns the renderer, camera, scene, lights, animation loop, ResizeObserver, GLTFLoader, OrbitControls, and resource disposal. It returns:

```ts
interface ViewerRuntime {
  loadExterior(url: string): Promise<void>;
  setAutoRotate(enabled: boolean): void;
  setVariant(variantId: string): Promise<void>;
  setSkeletonVisible(visible: boolean): Promise<void>;
  resetCamera(): void;
  dispose(): void;
}
```

Respect `prefers-reduced-motion`, cap device pixel ratio at 2, abort or ignore stale loads, traverse and dispose geometries/materials/textures, and render a descriptive error state if WebGL or the GLB fails. Do not load Three.js for research-only/index-only records.

- [ ] **Step 6: Implement the asset validator**

The CLI checks that every referenced local file exists under `public/specimens`, its source URL and license are present, skeletons declare alignment, color variants use unique IDs, hotspots reference valid nodes or normalized coordinates, and unreviewed exteriors are never published as available.

- [ ] **Step 7: Verify capabilities, fallbacks, and validation**

Run: `npm test -- tests/specimen/capabilities.test.ts tests/components/specimen-viewer.test.tsx && npm run assets:validate`

Expected: tests pass and the empty reviewed-asset set validates successfully.

- [ ] **Step 8: Commit**

```bash
git add lib/specimen components/specimen scripts/validate-assets.ts tests/specimen tests/components/specimen-viewer.test.tsx
git commit -m "feat: add scientifically gated specimen viewer"
```

### Task 8: Integrate taxon routes and methodology

**Files:**
- Create: `app/taxa/[slug]/page.tsx`
- Create: `app/methodology/page.tsx`
- Modify: `app/page.tsx`
- Modify: `components/atlas/AtlasShell.tsx`
- Create: `tests/components/taxon-page.test.tsx`

**Interfaces:**
- Consumes: repository, atlas shell, specimen viewer, research panel, and references.
- Produces: static taxon pages for every search-index slug and an evidence-methodology page.

- [ ] **Step 1: Write route-level rendering tests**

```tsx
it("renders the flagship research record without pretending a model exists", () => {
  render(<TaxonPage params={Promise.resolve({ slug: "tyrannosaurus-rex" })} />);
  expect(screen.getByRole("heading", { name: "Tyrannosaurus rex" })).toBeVisible();
  expect(screen.getByText(/reviewed 3D reconstruction is in production/i)).toBeVisible();
  expect(screen.getByRole("heading", { name: /reconstruction evidence/i })).toBeVisible();
});
```

- [ ] **Step 2: Verify the route test fails**

Run: `npm test -- tests/components/taxon-page.test.tsx`

Expected: FAIL because the route and methodology page do not exist.

- [ ] **Step 3: Implement static routes and metadata**

Use `generateStaticParams()` from `listTaxa()`. Complete records render the full research panel; index-only entries render accepted name/status, aliases, and a clearly bounded incomplete record. Unknown slugs call `notFound()`. Metadata includes scientific name and status without claiming scientific accuracy for missing models.

- [ ] **Step 4: Implement the methodology page**

Explain evidence classes, confidence, source hierarchy, generated-mesh limitations, publication gates, color uncertainty, record versioning, and the correction path. Link the temporary brand status and state that visual polish does not convert inference into fact.

- [ ] **Step 5: Verify integrated rendering**

Run: `npm test -- tests/components/taxon-page.test.tsx && npm run content:validate && npm run build`

Expected: flagship, index-only, unknown-slug, metadata, and methodology tests pass; build succeeds.

- [ ] **Step 6: Commit**

```bash
git add app components/atlas/AtlasShell.tsx tests/components/taxon-page.test.tsx
git commit -m "feat: integrate atlas taxon experience"
```

### Task 9: Add browser, accessibility, and release verification

**Files:**
- Create: `playwright.config.ts`
- Create: `tests/e2e/atlas.spec.ts`
- Create: `tests/e2e/accessibility.spec.ts`
- Create: `README.md`
- Modify: `package.json`

**Interfaces:**
- Consumes: the complete application.
- Produces: reproducible browser verification and the foundation handoff.

- [ ] **Step 1: Write the end-to-end vertical slice**

```ts
test("searches the wider index and preserves honest availability", async ({ page }) => {
  await page.goto("/taxa/tyrannosaurus-rex");
  await page.getByRole("button", { name: /search dinosaurs/i }).click();
  await page.getByRole("combobox", { name: /search dinosaurs/i }).fill("Apatosaurus");
  await expect(page.getByRole("option", { name: /Apatosaurus.*reconstruction pending/i })).toBeVisible();
  await page.getByRole("option", { name: /Apatosaurus.*reconstruction pending/i }).click();
  await expect(page).toHaveURL(/\/taxa\/apatosaurus$/);
  await expect(page.getByText(/full research record is still being prepared/i)).toBeVisible();
});
```

Add tests for keyboard-only search, methodology navigation, T. rex evidence/citations, desktop gate behavior, reduced motion, and zero serious axe violations.

- [ ] **Step 2: Install the Playwright browser and run the red suite**

Run: `npx playwright install chromium && npm run test:e2e`

Expected: any missing selectors or accessibility failures appear as explicit failing assertions, not timeouts caused by an absent server; Playwright's `webServer` starts `npm run dev`.

- [ ] **Step 3: Fix only demonstrated integration defects**

Adjust accessible names, focus return, overflow containment, static routing, or reduced-motion behavior in the responsible focused component. Do not weaken assertions to make tests green.

- [ ] **Step 4: Document the foundation and its honest boundary**

`README.md` must include the product promise, temporary-name note, prerequisites, commands, data locations, evidence model, asset publication gates, and this explicit status: “The atlas foundation is functional; reviewed life-reconstruction assets are produced and approved in a separate pipeline.”

- [ ] **Step 5: Run the complete verification suite**

Run:

```bash
npm run lint
npm test
npm run content:validate
npm run assets:validate
npm run build
npm run test:e2e
npm audit --audit-level=high
```

Expected: every command exits 0, no high/critical audit finding remains, and the browser checks pass in desktop Chromium.

- [ ] **Step 6: Commit**

```bash
git add playwright.config.ts tests/e2e README.md package.json package-lock.json app components
git commit -m "test: verify atlas foundation end to end"
```

## Plan boundary and next plans

This plan intentionally does not manufacture or approve a dinosaur mesh. Once the foundation is green, create two further plans:

1. **Flagship reconstruction pilot:** source review, reconstruction brief, reference views, Apple-local generator benchmark, Blender correction, license/provenance manifest, scientific visual review, optimization, and integration for one species.
2. **Launch collection expansion:** repeat the proven workflow for the other 15 species, add any compatible skeleton assets, and enforce final release gates.

That boundary keeps a replaceable and experimentally uncertain production tool from destabilizing the independently useful atlas software.
