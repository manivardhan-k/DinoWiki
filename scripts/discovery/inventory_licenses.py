"""Inventory both lockfiles using the installed service environment and a clean npm ci tree."""

import argparse
import csv
import hashlib
import io
import json
import re
import tomllib
import zipfile
from importlib import metadata
from pathlib import Path
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[2]
SERVICE = ROOT / "services/ml"
FIELDS = ("ecosystem", "package", "version", "lock_location", "dependency", "installed", "license",
          "evidence", "release_url", "wheel_or_member", "notice_sha256")
NOTICE_LABELS = {
    "ad6f5853fba0ca0d159d0f58d49ae49830c2f8c93f7a92648b9ce90adb4c6ccd": "NVIDIA CUDA Toolkit EULA",
    "49cf79bdb35734b52fe6203013b3bd759f81e998cd32aa2c65c51db9a88c61d2": "NVIDIA Software Development Kits license",
    "0f0174a6b4e0b33ac26375bf729533075b32f4c51a5b6802a3d742d7dcdc9a76": "BSD 3-clause notice (NCCL)",
    "9e45e856bedccee9f67254082ca11851d954de2fed7448c4bed19ad9aab99a91": "Apache-2.0",
}


def npm_rows(frontend):
    packages = json.loads((frontend / "package-lock.json").read_bytes())["packages"]
    root = packages.pop("")
    direct = {f"node_modules/{n}" for n in (*root["dependencies"], *root["devDependencies"])}
    for key, lock in sorted(packages.items()):
        name = lock.get("name") or key.rsplit("node_modules/", 1)[-1]
        path = frontend / key / "package.json"
        local = path.is_file()
        if local:
            pkg = json.loads(path.read_bytes())
            if (pkg["name"], pkg["version"], pkg.get("license")) != (name, lock["version"], lock.get("license")):
                raise ValueError(f"Installed metadata disagrees with the lock at {key}")
        elif not lock.get("optional"):
            raise ValueError(f"Missing {key}. Use the tree from a complete npm ci.")
        scope = ("direct " if key in direct else "transitive ") + ("dev" if lock.get("dev") else "production")
        yield ("npm", name, lock["version"], key, scope, local, lock.get("license") or "Undeclared",
               "installed package.json and lock" if local else "optional lock entry",
               f"https://www.npmjs.com/package/{name}/v/{lock['version']}", "", "")


class WheelRange(io.RawIOBase):
    """Seek in a pinned public wheel without downloading the native libraries inside."""

    def __init__(self, wheel):
        self.url, self.size, self.position = wheel["url"], wheel["size"], 0
        if not self.url.startswith("https://files.pythonhosted.org/"):
            raise ValueError("Expected a public PyPI wheel")

    def tell(self):
        return self.position

    def seek(self, offset, whence=0):
        self.position = {0: 0, 1: self.position, 2: self.size}[whence] + offset
        if self.position < 0:
            raise OSError("Negative wheel offset")
        return self.position

    def read(self, size=-1):
        remaining = self.size - self.position
        size = remaining if size < 0 else min(size, remaining)
        if size <= 0:
            return b""
        if size > 2_000_000:
            raise ValueError("Unexpectedly large wheel notice or directory")
        start, end = self.position, self.position + size - 1
        req = Request(self.url, headers={"Range": f"bytes={start}-{end}", "Accept-Encoding": "identity"})
        with urlopen(req, timeout=30) as response:
            if response.status != 206 or response.headers.get("Content-Range") != f"bytes {start}-{end}/{self.size}":
                raise ValueError("Publisher did not return the requested wheel range")
            data = response.read(size + 1)
        if len(data) != size:
            raise ValueError("Incomplete wheel range")
        self.position += size
        return data


def declaration(expression, legacy, classifiers):
    if expression:
        return expression, "License-Expression"
    if legacy and legacy.strip():
        return legacy.strip(), "License"
    labels = [c.rsplit(" :: ", 1)[-1] for c in classifiers if c.startswith("License ::")]
    return " / ".join(labels), "license classifier"


def publisher_evidence(package):
    name, version = package["name"], package["version"]
    with urlopen(f"https://pypi.org/pypi/{name}/{version}/json", timeout=30) as response:
        release = json.load(response)
    info = release["info"]
    wheel = min(package["wheels"], key=lambda x: (x["size"], x["url"]))
    matches = any(f["url"] == wheel["url"] and f["size"] == wheel["size"]
                  and "sha256:" + f["digests"]["sha256"] == wheel["hash"] for f in release["urls"])
    if info["version"] != version or not matches:
        raise ValueError(f"Publisher release differs from the locked {name} wheel")
    label, basis = declaration(info.get("license_expression"), info.get("license"), info.get("classifiers") or [])
    if label:
        return label, "PyPI " + basis, "", ""
    names, labels, digests = [], [], []
    with zipfile.ZipFile(WheelRange(wheel)) as archive:
        for entry in archive.infolist():
            if not re.search(r"(^|/)(licen[cs]e|copying|copyright|eula|notice)([._-]|$)", entry.filename, re.I):
                continue
            if entry.file_size > 2_000_000:
                raise ValueError(f"Oversized notice in {name}")
            digest = hashlib.sha256(archive.read(entry)).hexdigest()
            names.append(entry.filename)
            digests.append(digest)
            labels.append(NOTICE_LABELS.get(digest, "Unclassified publisher notice"))
    wheel_name = wheel["url"].rsplit("/", 1)[-1]
    if not names:
        return "Undeclared", "PyPI and wheel directory checked", wheel_name, ""
    return " / ".join(labels), "packaged notice", wheel_name + "#" + " | ".join(names), " | ".join(digests)


def python_rows():
    project = tomllib.loads((SERVICE / "pyproject.toml").read_text())
    scopes = {"direct service": project["project"]["dependencies"],
              "direct visual": project["project"]["optional-dependencies"]["visual"],
              "direct dev": project["dependency-groups"]["dev"]}
    direct = {re.match(r"[A-Za-z0-9_.-]+", spec)[0]: scope for scope, specs in scopes.items() for spec in specs}
    for p in sorted(tomllib.loads((SERVICE / "uv.lock").read_text())["package"], key=lambda x: x["name"]):
        if "virtual" in p["source"]:
            continue
        name, version = p["name"], p["version"]
        try:
            dist = metadata.distribution(name)
        except metadata.PackageNotFoundError:
            dist = None
        if dist is None:
            label, basis, member, digest = publisher_evidence(p)
        else:
            if dist.version != version:
                raise ValueError(f"Installed {name} {dist.version} differs from the lock")
            m = dist.metadata
            label, field = declaration(m.get("License-Expression"), m.get("License"), m.get_all("Classifier", []))
            basis, member, digest = "installed METADATA " + field, "", ""
        yield ("PyPI", name, version, name, direct.get(name, "transitive"), dist is not None,
               label or "Undeclared", basis, f"https://pypi.org/project/{name}/{version}/", member, digest)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--frontend", type=Path, default=ROOT, help="clean npm ci tree with the same lock")
    parser.add_argument("--output", type=Path, default=SERVICE / ".artifacts/dependency-licenses.csv")
    args = parser.parse_args()
    if (args.frontend / "package-lock.json").read_bytes() != (ROOT / "package-lock.json").read_bytes():
        parser.error("the supplied frontend tree has a different package lock")
    rows = [*npm_rows(args.frontend), *python_rows()]
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with args.output.open("w", newline="", encoding="utf-8") as out:
        writer = csv.writer(out, lineterminator="\n")
        writer.writerow(FIELDS)
        writer.writerows(rows)
    print(f"{len(rows)} locked dependency entries written to {args.output}")
