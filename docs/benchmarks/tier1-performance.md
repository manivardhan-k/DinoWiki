# Local Tier 1 retrieval performance

On December 5, 2026, median warm hybrid search took **7.88 ms with MiniLM** and **13.59 ms with BGE** across 32 requests each. The first hybrid request in a fresh Python process took a median **270 ms** and **394 ms**, respectively. All measurements used the 88-record Tier 1 index and its local model files. [Individual samples, file sizes and backend hashes](./tier1-performance.json)

## Time to embed the atlas

On December 6, five fresh processes per model encoded all 88 distinct Tier 1 texts on the same Apple M2 Pro. MiniLM took a median of **665 ms**, and BGE took **1,317 ms**. The samples used the production batch size of eight and two ONNX intra-op CPU threads. Each of the ten matrices matched its corresponding saved 88 × 384 index element for element. [All encoding measurements](tier1-encoding-time.json)

| Encoder | Runs | Model load p50 | Encode 88 texts p50 | Encode 88 texts p95 | Saved index |
| --- | ---: | ---: | ---: | ---: | ---: |
| MiniLM | 5 | 188.7 ms | 664.8 ms | 706.3 ms | 175,912 bytes |
| BGE | 5 | 259.8 ms | 1,317.5 ms | 1,328.4 ms | 175,844 bytes |

The models took turns running first. The load timer covers local model and tokenizer verification and ONNX session creation. The encoding timer starts after loading and covers tokenization, inference, pooling and normalization. Source checks, disk writes, matrix comparison and downloads are outside the encoding timer. Filesystem caching remained enabled. With five samples, nearest-rank p95 is the slowest run. To reproduce, build both Tier 1 indexes and run `.venv/bin/python -m evaluation.time_embeddings --repeats 5` from `services/ml`. The command reads the saved indexes and writes its measurements to `.artifacts/tier1-encoding-time.json`.

## Warm service

One fresh worker handled each row. It sent the four public queries once as a warm-up, then repeated them in order eight times, for 32 measured requests per row and 224 total. Search requested six results. Each elapsed time covers an in-process HTTP request through FastAPI, including serialization, source validation, retrieval and response construction. The test client decoded the result after stopping the timer. Browser rendering, a network socket and a text generator are outside these measurements.

| Operation | Requests | p50 (ms) | p95 (ms) | Peak process RSS (MiB) |
|---|---:|---:|---:|---:|
| BM25 search | 32 | 2.50 | 2.73 | 50.6 |
| MiniLM semantic search | 32 | 7.48 | 8.47 | 367.0 |
| MiniLM hybrid search | 32 | 7.88 | 13.66 | 366.4 |
| MiniLM Ask | 32 | 7.29 | 8.69 | 371.9 |
| BGE semantic search | 32 | 13.42 | 15.23 | 539.1 |
| BGE hybrid search | 32 | 13.59 | 14.92 | 558.5 |
| BGE Ask | 32 | 13.79 | 15.04 | 531.4 |

The queries covered the extent of tyrannosaur scales, horn use in combat, original T. rex color and Velociraptor skin. Both encoders returned an extractive answer about scales and original color and abstained on Velociraptor skin. For horn combat, BGE returned an extractive answer and MiniLM abstained on the timed code version. Each outcome repeated eight times.

| Ask response | Samples | p50 (ms) | p95 (ms) |
|---|---:|---:|---:|
| MiniLM extractive | 16 | 7.34 | 13.85 |
| MiniLM insufficient evidence | 16 | 6.98 | 7.68 |
| BGE extractive | 24 | 13.78 | 15.04 |
| BGE insufficient evidence | 8 | 13.79 | 14.73 |

## Fresh processes

Each row uses three distinct Python processes, 30 processes in total. The import row times importing the service module after Python starts. Every endpoint row times its first request after constructing the app and test client. Each worker starts with empty Python, BM25 and ONNX session caches. First requests run without a preceding health call, since checking semantic readiness loads the model. Times across rows cannot be added to derive a measured startup time. The operating system file cache stayed enabled throughout.

| Operation | p50 (ms) | p95 (ms) | Highest peak RSS across three processes (MiB) |
|---|---:|---:|---:|
| Import service | 163 | 255 | 45.6 |
| Readiness with MiniLM | 275 | 390 | 372.5 |
| Readiness with BGE | 421 | 427 | 544.4 |
| BM25 search | 5.37 | 7.51 | 49.5 |
| MiniLM semantic search | 276 | 296 | 375.4 |
| MiniLM hybrid search | 270 | 339 | 372.5 |
| MiniLM Ask | 308 | 322 | 369.2 |
| BGE semantic search | 369 | 410 | 558.3 |
| BGE hybrid search | 394 | 397 | 558.5 |
| BGE Ask | 412 | 483 | 553.9 |

Both tables use nearest-rank percentiles. At three samples, cold p95 is the slowest observation. RSS is the process high-water mark through the measured request. It includes Python, test client, model verification and ONNX allocations. The extracted answer rows use per-response timings and share their encoder’s worker.

## Machine, data and reproduction

The test ran serially on an Apple M2 Pro with 10 cores and 16 GiB of unified memory, macOS 27.2.1 arm64, Python 3.12.13 and ONNX Runtime 1.32.0. One-minute system load was 3.70 at the start and 3.46 at the end. A separate Python process had occupied about one core shortly before timing. This was a shared desktop with warm filesystem pages, one client and four distinct questions.

The Tier 1 manifest occupied 71,595 bytes. The MiniLM and BGE vector archives occupied 175,912 and 175,844 bytes, respectively, including the metadata that binds vectors to source records. Weights occupied 86.2 MiB for MiniLM and 126.9 MiB for BGE. The service was at Git commit `4ad58f6`. Source hashes matched at both ends of the run. The corpus version starts with `d88fb943`. [Machine-readable record](./tier1-performance.json)

Use the service environment with both encoders provisioned and both indexes built. From `services/ml`, run the command below. It writes a new measurement under the ignored local artifacts directory.

```sh
.venv/bin/python -m evaluation.run_performance --cold-repeats 3 --warm-cycles 8
```
