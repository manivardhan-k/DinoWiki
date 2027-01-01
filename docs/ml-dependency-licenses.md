# DinoWiki dependency and model licenses

> Historical experiment notes. See the [current export](../README.md) for available inputs, features and package versions.

The December 6 release check found a license declaration or packaged notice for **680 of 681 locked dependency entries**. All **533 packages installed on the M2 Pro** had license evidence. The single unresolved entry was the CUDA Toolkit metapackage for other platforms. The inventory records the source of every label, including broad classifiers where the publisher supplied only those. [Full inventory](ml-dependency-licenses.csv)

| Package set | Locked | Installed on this Mac | Verification |
| --- | ---: | ---: | --- |
| Frontend and its development tools | 609 | 482 | A clean `npm ci` installed every required package. All 482 local manifests agreed with the lock on name, version and license. The other 127 were optional lock entries. Nested copies each have a row. |
| Python service, visual extra and development tools | 72 | 51 | Each installed distribution matched its locked version. Of 21 other-platform entries, eight had PyPI declarations and twelve had identifiable notices in the publisher's wheel. |

The clean frontend install used Node 26.10.0 and npm 11.19.1. Its 86 tests, three validators, TypeScript and production build passed. The prerender manifest contained 50 taxon routes. For Python, the table excludes the local `dinowiki-ml` project and includes all third-party entries in the uv lock.

## Terms that matter for this project

- GSAP 3.15.0 uses its own Standard “No Charge” License. It permits ordinary website and web-app use and restricts competing visual animation builders and removal of proprietary notices. The package points directly to the publisher's terms. [GSAP Standard License](https://gsap.com/community/standard-license/)
- The image-processing stack includes `sharp` under Apache-2.0 and the macOS libvips binary under LGPL-3.0-or-later. The binary package's README lists its bundled components and their individual terms. The production lock also includes CC-BY-4.0 browser-support data from `caniuse-lite`. [Sharp installation and licensing](https://sharp.pixelplumbing.com/install/#licences) · [caniuse-lite package](https://www.npmjs.com/package/caniuse-lite/v/1.0.30001809)
- Python's local runtime includes composite declarations for NumPy and PyTorch. Their `.dist-info/licenses/` directories carry component notices. The project reads papers as JATS XML through Python's standard library. Its lock contains no PDF parser. [Python environment](../services/ml/pyproject.toml) · [Paper rights and exclusions](ml-paper-access.md)
- The twelve conditional wheels with blank license fields contained nine identical copies of NVIDIA's CUDA Toolkit agreement, a cuDNN SDK agreement, an NCCL three-clause BSD notice and an NVTX Apache-2.0 notice. The inventory gives the wheel filename, exact member and SHA-256 of each notice. The 2,607-byte `cuda-toolkit==13.2.2` metapackage supplied neither a declaration nor a notice file. Its own license remains **undeclared**. [Pinned CUDA metapackage](https://pypi.org/project/cuda-toolkit/13.2.2/)

## Data and model rights

MiniLM's pinned weights are Apache-2.0, BGE's are MIT, and the paired OpenCLIP weights are MIT. The local Ollama runtime also reported the pinned `qwen3:4b` digest and supplied an Apache-2.0 license. Qwen is used for offline experiments. The live Ask path quotes reviewed records. [Text weights and revisions](../services/ml/README.md) · [CLIP revision and asset-specific rights](ml-visual-corpus.md) · [Generator receipt](benchmarks/generator-smoke.json)

Scientific source permissions are recorded per paper, description and model. The December 6, 2026 inventory covered five papers and 48 CC0 PBDB descriptions. The [current corpus](ml-paper-access.md) contains 624 passages and data entries from 15 articles and one dataset. SUE has noncommercial terms. Hatcher's exact export retains an upstream provenance caveat, and the life illustration is restricted to internal use. Git ignores local XML, weights, generated indexes, reviewer exports and environment files. The release tree contained no tracked files in those cache or environment-file locations. [Paper access review](ml-paper-access.md) · [Visual corpus](ml-visual-corpus.md)

## Reproduce

From a checkout with a fresh `npm ci` and the locked Python environment installed with `uv sync --locked --extra visual`, run the following from the repository root.

```sh
services/ml/.venv/bin/python scripts/discovery/inventory_licenses.py
```

If the complete npm installation is in a temporary checkout, pass its path with `--frontend`. The script checks that both frontend lockfiles are identical. It reads installed package metadata locally, then consults the exact PyPI releases for dependencies absent on this platform. For a missing declaration it checks a pinned wheel's directory and reads its notice members using HTTPS byte ranges. The registry confirms the pinned wheel digest and size. Each extracted notice passes its ZIP checksum and receives a SHA-256. The full native GPU binaries were never installed or downloaded.

The default output is `services/ml/.artifacts/dependency-licenses.csv`. The recorded Mac inventory has SHA-256 `416a4c0168c1d7649e82e307cf2048fee82664adb51f69295233bb55cad66af8`. Installer selection on a different platform can change the installed column.
