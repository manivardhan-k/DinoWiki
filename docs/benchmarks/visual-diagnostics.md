# Historical visual search on three dinosaur models

These measurements predate the public export. The original render set is outside its scope.

Four of five queries that specified a cataloged model by name or by taxon and role returned it first. All five returned at least one view of it in the first five. Each target contributed six eligible views to the pool of 18. These counts use the atlas catalog. The separate human review covers whether anatomy and viewing angle actually satisfy a question. Per-query results, image IDs and timings

| Query from the frozen worksheet | Expected model | First result | Matching views in first five |
| --- | --- | --- | ---: |
| A mounted skeleton of a three-horned dinosaur | Hatcher | Hatcher | 2/5 |
| Show me a fleshed-out Triceratops | Triceratops illustration | Triceratops illustration | 3/5 |
| A mounted Tyrannosaurus rex skeleton | SUE | SUE | 5/5 |
| The Smithsonian Hatcher composite | Hatcher | Triceratops illustration | 1/5 |
| The Field Museum cast of SUE | SUE | SUE | 5/5 |

The Hatcher name query ranked an illustration above the named museum mount. In a separate smoke run, a skin-color query returned SUE even though the studio renders contain no original color. A CLIP score ranks the available views by similarity. [Corpus, rights and smoke results](../ml-visual-corpus.md)

## Neighbors after excluding the query model

Each of the 18 default views was used as a query. The original experiment predates the move of the Triceratops illustration to internal storage. Its entire model family was excluded, including the production SUE alias. Each default search had twelve candidates. The six queries per row are different angles of one model. They produce 30 returned positions per row.

| Query model | Public views of the same taxon available per query | Same taxon in public-only top five | Internal drafts in top five with drafts enabled |
| --- | ---: | ---: | ---: |
| Hatcher | 6/12 | 6/30 | 21/30 |
| Triceratops illustration | 6/12 | 12/30 | 30/30 |
| SUE | 0/12 | 0/30 | 26/30 |

The three query models represent two taxa. SUE is the only public T. rex model in this image corpus, so excluding its family makes a public same-taxon match impossible. Adding drafts produced 77 draft views across 90 returned positions. This measures how frequently internal candidates occupy the results when explicitly included. It does not establish their anatomical relevance.

## Timings on the local API

| POST route | First request, median of 3 fresh processes | Warm median | Warm p95 | Warm requests | Peak worker RSS |
| --- | ---: | ---: | ---: | ---: | ---: |
| Text-to-image | 4.19 s | 28.7 ms | 30.0 ms | 15 | 1,525 MiB |
| Similar existing view | 7.7 ms | 4.3 ms | 4.6 ms | 54 | 61 MiB |

The run used an Apple M2 Pro with 16 GiB RAM, macOS 27.2.1, OpenCLIP 3.3.0 and PyTorch 2.15.0 on CPU. The timer spans each in-process HTTP request through JSON decoding, including verification of the result images. Browser transfer, PNG decoding and Python process startup are outside the interval. Text weights load on the first text request. Existing-view search reads the precomputed index. Fresh processes shared the operating system's file cache. Percentiles use nearest rank.
