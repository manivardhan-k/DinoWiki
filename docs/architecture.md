# How DinoWiki answers a question

[Project overview](../README.md) · [Experiments](experiments.md) · [Service setup](../services/ml/README.md)

DinoWiki has three distinct sources of answers. The browser knows the collection. The local reader can search reviewed records and a pinned research library. The public research service can add dated evidence to a local database. Opening a saved page never changes the atlas used by the benchmarks.

```mermaid
flowchart TD
    Q["Name or question"] --> UI["Next.js search dialog"]
    UI -->|Name or catalog filter| C["Typed catalog in the browser"]
    C --> T["Species record and references"]
    T -->|If available| M["Three.js model or point cloud"]
    UI -->|Evidence question| A["FastAPI reader"]
    A --> F["Structured facts and measurements"]
    A --> R["BM25 and MiniLM retrieval"]
    R --> D["Catalog, claims and papers"]
    F --> V["Check scope, source and quotation"]
    D --> V
    V --> B["Cited answer blocks and explicit gaps"]
    B -->|Eligible gap only| S["Search local SQLite index"]
    S -->|Cache miss| P["Fetch approved public sources"]
    P --> I["Index dated evidence"]
    I --> S
    S --> H["Public result or evidence gap"]
    UI -->|Unknown name and confirmation| N["Verify dinosaur identity"]
    N -->|Accepted| I
    I -->|Confirmed page request| L["Local research profile"]
```

## What the indexes contain

| Input | Snapshot | Purpose and boundaries |
| --- | ---: | --- |
| [Species index](../data/taxa/index.json), [dossiers](../data/taxa/research-dossiers.json) and [original records](../data/taxa/records) | 50 active, 4 archived | Dossier status governs visibility. A profile can exist without media. |
| [Reader facts](../lib/discovery/reader-facts.ts) | 54 records | Species, units, ranges, age, diet, places, site IDs and source pointers used in structured answers. |
| [Catalog index](../services/ml/dinowiki_ml/corpus.py) | 669 units | 54 taxon entries, 421 fields and 194 claims. A name helps navigation. A claim can carry its competing interpretation. |
| [PBDB supplement](../services/ml/sources/pbdb-descriptions.json) | 48 descriptions | Additional evidence search and specimen IDs. These are labeled separately from reviewed claims. |
| [Paper manifest](../services/ml/sources/paper-passages.json) | 624 entries | Text from 15 article inputs plus selected Benson body-mass data. Searches return a passage or table entry with its locator. A reference in a bibliography alone supplies no searchable article text. |
| [Live research](../services/ml/dinowiki_ml/research_search.py) | Varies by installation | SQLite FTS5 stores public passages and their provenance separately. A lookup can cache evidence without saving a page. |

The [facts exporter](../scripts/discovery/export-reader-facts.ts) derives the shared facts from the same inputs as the browser. Its [version file](../data/taxa/reader-facts-version.json) binds a facts digest to a catalog version. Paper receipts and index hashes detect changed inputs. The [embedding builder](../services/ml/dinowiki_ml/embeddings.py) can reuse unchanged text vectors and validates order, version and vector checksums on load.

## Trace a request

1. **Classify the request.** The [search dialog](../components/search/SearchDialog.tsx) normalizes names and tries local catalog answers. For example, a place filter can return individual fossil sites. A site records an occurrence and cannot establish the full geographic range of an animal.
2. **Separate independent questions.** The menu sends evidence requests to `POST /ask/reader/v2` on loopback. The [reader](../services/ml/dinowiki_ml/reader_v2.py) and [browser](../lib/discovery/reader-v2.ts) share query rules. “Where was it found?” and a question about feathers may need different sources. Filters describing a single list stay together.
3. **Choose evidence.** The [measurement selector](../services/ml/dinowiki_ml/measurements.py) checks quantity, whole animal versus part, species, specimen and study. A general adult T. rex length can use the profile’s 12–13 m. The 2011 study request selects the 11–12 m sample instead. A comparison can legitimately return several values. Missing evidence stays a gap.
4. **Rank passages when needed.** [BM25](../services/ml/dinowiki_ml/retrieval.py) rewards literal terms. MiniLM encodes a query into a normalized 384-dimensional vector using ONNX Runtime on CPU. Dot products rank semantic matches. Hybrid search adds reciprocal rank contributions of `1 / (60 + rank)`. The PBDB search gives a unique eligible specimen identifier priority over similarity. Atlas and paper records keep separate locators.
5. **Validate and render.** The [evidence checker](../services/ml/dinowiki_ml/evidence.py) verifies eligibility, source text and quotation boundaries. The browser checks the response against its expected versions and evidence. A multi-part answer can retain a supported finding alongside a missing one. These checks catch a changed quote. They cannot prove that the quote fully answers the question.

**Model boundary.** Extract mode is the default. The service can consult a pinned local Qwen3 4B through Ollama for eligible unresolved qualitative questions, with a separate relevance check. Direct facts, measurements and excerpts work without it. `DINOWIKI_READER_V2=verified` enables experimental prose checks. The frozen run used extract mode. It had no active generative writer. [Reader configuration](../services/ml/README.md)

## When the atlas runs out of evidence

The [public client](../lib/discovery/research.ts) sends eligible gaps from a successfully validated response to `POST /research/ask`. A service outage, a failed integrity check or an ambiguous comparison does not trigger an external retry.

The [research service](../services/ml/dinowiki_ml/research.py) checks the local cache first. On a miss, [source adapters](../services/ml/dinowiki_ml/research_sources.py) request a name and topic terms from a fixed set of providers. The Natural History Museum supplies structured facts, the Paleobiology Database supplies taxonomy and localities, Europe PMC supplies eligible CC BY or CC0 abstracts, and Wikipedia supplies attributed revision-linked excerpts. Results are indexed **before** selection. Structured fields take priority. Passage selection requires topic agreement and can use MiniLM. A source outage and an unsuccessful evidence search have different outcomes.

A bare name follows a separate path. Choosing **Research dinosaur** sends `POST /research/pages` with explicit confirmation. A museum entry or eligible PBDB dinosaur taxon must confirm identity. Repeated saves reuse the route. `GET /research/pages/{slug}` assembles the [supported sections](../services/ml/dinowiki_ml/research_profile.py) each time the [page](../components/research/SavedPage.tsx) opens. This lets an older saved record benefit from better formatting without another download. Only Irritator currently has supplementary editorial notes. No model is fetched.

The reader stores this data in `services/ml/.artifacts/research.sqlite3`. `DINOWIKI_RESEARCH_DB` selects an alternate file. Browser sessions using the same reader share the saved collection. A cold lookup needs network access. Previously indexed evidence can be reused offline.

## Rendering and provenance

The [model manifest](../data/taxa/assets/models.json) determines whether the page mounts [ModelStage](../components/specimen/ModelStage.tsx). The [viewer](../components/specimen/viewer-runtime.ts) loads a GLB, uses a species-specific opening direction and builds the point cloud from mesh vertices. It is another rendering of the same illustration. It contains no independent fossil measurements. The [ledger](../data/asset-provenance.json) connects each thumbnail to its model, origin, modifications, license and digest.

Reconstruction claims carry source IDs, confidence, a review date and an evidence class such as direct observation, phylogenetic inference, biomechanical inference, plausible or disputed. The viewer describes unknown soft tissue separately. File integrity, editorial review and scientific approval mean different things. This export contains zero formally approved reconstructions.
