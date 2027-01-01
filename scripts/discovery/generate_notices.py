"""Generate the export notice from the ledger and installed runtime metadata."""
import argparse
import csv
from contextlib import redirect_stdout
from importlib import metadata
from io import StringIO
import json
from pathlib import Path
import subprocess

from packaging.requirements import Requirement

from inventory_licenses import ROOT, SERVICE, declaration, npm_rows


def dependencies():
    # Keep conditional npm builds in the inventory on every platform.
    for _, name, version, _, scope, _, label, *_ in npm_rows(ROOT):
        if scope.endswith("production"):
            yield "npm", name, version, label
    locked = subprocess.check_output(
        ["uv", "export", "--frozen", "--no-dev", "--no-emit-project", "--no-hashes",
         "--no-annotate", "--format", "requirements-txt"], cwd=SERVICE, text=True)
    with (ROOT / "docs/ml-dependency-licenses.csv").open() as stream:
        other_platforms = {(row["package"].lower(), row["version"]): row["license"]
                           for row in csv.DictReader(stream) if row["ecosystem"] == "PyPI"}
    for line in locked.splitlines():
        if not line or line.startswith("#"):
            continue
        requirement = Requirement(line)
        name = requirement.name
        if requirement.marker and not requirement.marker.evaluate():
            version = next(iter(requirement.specifier)).version
            yield "Python", name, version, other_platforms[name.lower(), version]
            continue
        package = metadata.distribution(name)
        if package.version not in requirement.specifier:
            raise ValueError(f"Unexpected version for {name}")
        meta = package.metadata
        label, _ = declaration(meta.get("License-Expression"), meta.get("License"), meta.get_all("Classifier", []))
        yield "Python", name, package.version, label or "Undeclared"


def next_components():
    """Include vendored code that has no separate npm lock entry."""
    folder = ROOT / "node_modules/next/dist/compiled"
    if not folder.is_dir():
        raise ValueError("Install the locked Next.js package before generating notices")
    for manifest in sorted(folder.rglob("package.json")):
        info = json.loads(manifest.read_bytes())
        if not info.get("name"):  # module format marker, e.g. Babel's helpers/esm
            continue
        label = info.get("license")
        notice = manifest.parent / "LICENSE"
        if not label and notice.is_file():
            text = notice.read_text(errors="replace").strip()
            label = "MIT (bundled notice)" if text.startswith("MIT License") else "See bundled LICENSE"
        yield (manifest.parent.relative_to(folder).as_posix(), info["name"],
               info.get("version", "Not stated"), label or "Not stated")


def check_traces():
    """Catch additional npm roots brought into the production server by the build."""
    modules = ROOT / "node_modules"
    traces = list((ROOT / ".next").rglob("*.nft.json"))
    if not traces:
        raise ValueError("Run npm run build before checking production traces")
    packages = json.loads((ROOT / "package-lock.json").read_bytes())["packages"]
    for trace in traces:
        for source in json.loads(trace.read_bytes())["files"]:
            path = (trace.parent / source).resolve()
            if not path.is_relative_to(modules):
                continue
            # The nearest package root in the lock must be present in the notice.
            root = next((p for p in path.parents if p.parent.name == "node_modules"
                         or (p.parent.name.startswith("@") and p.parent.parent.name == "node_modules")), None)
            record = packages.get(root.relative_to(ROOT).as_posix()) if root else None
            if not record or record.get("dev") or not record.get("version"):
                raise ValueError(f"Unlisted server dependency in {trace.name}: {path.relative_to(ROOT)}")


def generate():
    ledger = json.loads((ROOT / "data/asset-provenance.json").read_bytes())
    print("""# Third-party notices

The [MIT license](LICENSE) covers original DinoWiki code and original documentation.
Each third-party asset, data source and software component retains its own terms.
This inventory records the evidence found for the files in this export.

## Models and fonts

The Sketchfab adaptations listed below and their gallery images use
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). DinoWiki rendered each
gallery image from the opening view of the adapted model. The other models
and gallery images use [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The
[asset ledger](data/asset-provenance.json) records file origins, transformations and digests.
""")
    for a in ledger["assets"]:
        font = a["path"].startswith("app/fonts/")
        allowed = {"OFL-1.1"} if font else {"CC0 1.0", "CC BY 4.0"}
        if a["status"] != "verified" or a["license"] not in allowed:
            raise ValueError("Asset needs review before inclusion")
        if not font and not (a["license"] == "CC BY 4.0" and a["path"].endswith(".glb")):
            continue
        print(f"### {a['title']}\n")
        print(f"- [{a['creator']}]({a['sourceUrl']}) · [{a['license']}]({a['licenseUrl']})")
        print(f"- Checked {ledger['checkedOn']} · `{a['path']}`")
        print(f"- {a['intermediary']}")
        print(f"- Adaptation history — {a['transformations']}")
        if a.get("downloadUrl"):
            print(f"- [Recorded model file]({a['downloadUrl']})")
        print()
    print("""## Research data

- [The Paleobiology Database](https://paleobiodb.org/data1.2/taxa/list_doc.html) identifies
  its taxonomic data as [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).
  The two catalog snapshots and generated descriptions in [the source directory](services/ml/sources)
  include provider details, recorded query URLs and field selections.
- [Dataset S1, *Complete dataset and mass estimates*](https://doi.org/10.1371/journal.pbio.1001853.s011)
  by Roger B. J. Benson, Nicolás E. Campione, Matthew T. Carrano, Philip D. Mannion,
  Corwin Sullivan, Paul Upchurch and David C. Evans (2014).
  The [PLOS Figshare collection](https://plos.figshare.com/articles/dataset/_Rates_of_Dinosaur_Body_Mass_Evolution_Indicate_170_Million_Years_of_Sustained_Ecological_Innovation_on_the_Avian_Stem_Lineage_/1017672)
  lists `Dataset_S1.xls` under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
  DinoWiki [selected 43 rows](services/ml/sources/benson-2014-body-mass.json),
  normalized taxon names and summarized both mass estimates for 35 taxa,
  rounding the displayed values to three significant digits.
- The [accompanying article](https://doi.org/10.1371/journal.pbio.1001853)
  carries a separate [CC0 1.0 statement](https://creativecommons.org/publicdomain/zero/1.0/).
- Article references and passage locators identify the underlying publications.
  Full article files, locally generated passage indexes and downloaded encoder
  weights are external inputs. See the [source notes](docs/ml-paper-access.md).

## Bundled font notices

The following notices accompany the bundled Latin WOFF2 files.""")
    for path in sorted((ROOT / "app/fonts").glob("*/OFL.txt")):
        print(f"\n### {path.parent.name} · {path.name}\n\n```text")
        print("\n".join(line.rstrip() for line in path.read_text().splitlines()))
        print("```")
    print("""
## Runtime dependencies

The repository license checker reads the npm production lock and the default
Python service environment. The npm list includes optional platform variants
and dev-optional tools to cover different installations. A row does not imply
the package loads on every platform. The Python list evaluates the locked
platform markers, includes alternate platform rows from the version-matched\n[dependency inventory](docs/ml-dependency-licenses.csv) and excludes\ndevelopment and optional visual extras.
These labels report package metadata only.

| Ecosystem | Package | Version | Declared license |
| --- | --- | --- | --- |""")
    for ecosystem, name, version, label in sorted(set(dependencies())):
        print(f"| {ecosystem} | {name} | {version} | {' '.join(label.split())} |")

    next_version = json.loads((ROOT / "node_modules/next/package.json").read_bytes())["version"]
    print(f"""
### Components distributed with Next.js {next_version}

The checker inventories named manifests inside `next/dist/compiled`, including
components used by the browser, server and build tools. Directory names distinguish
separate copies. An omitted component version cannot be inferred from a same-name
npm package. The containing Next.js release identifies the copy.

| Directory | Package | Component version | Declaration or evidence |
| --- | --- | --- | --- |""")
    for folder, name, version, label in next_components():
        print(f"| `{folder}` | {name} | {version} | {label} |")

    three_version = json.loads((ROOT / "node_modules/three/package.json").read_bytes())["version"]
    print(f"""
### Other embedded code

The Next.js {next_version} distribution also includes compiled folders without
named manifests. These are tracked by their containing version. Individual
versions and license declarations are unavailable in those folders.
""")
    compiled = ROOT / "node_modules/next/dist/compiled"
    for folder in sorted(compiled.iterdir()):
        if folder.is_dir() and not any(folder.rglob("package.json")):
            print(f"- `{folder.name}`")
    print(f"""
The viewer imports loaders backed by the following libraries from `three@{three_version}/examples/jsm/libs`.
The containing release identifies the copy unless a component version is stated.

| Library | Evidence in the installed Three.js package |
| --- | --- |
| Draco | `draco/README.md` references Apache 2.0 |
| Basis Universal | `basis/README.md` references Apache 2.0 |
| Meshoptimizer 1.1 | `meshopt_decoder.module.js` header references MIT |
| ktx-parse | `ktx-parse.module.js` has no separate manifest |
| zstddec | `zstddec.module.js` has no separate manifest |""")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Check the built server and tracked notice")
    if parser.parse_args().check:
        check_traces()
        rendered = StringIO()
        with redirect_stdout(rendered):
            generate()
        if rendered.getvalue() != (ROOT / "THIRD_PARTY_LICENSES.md").read_text():
            parser.error("Export notices are stale")
        print("Export notices and production dependency traces checked")
    else:
        generate()
