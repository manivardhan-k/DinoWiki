"""Freeze the six neutral views per model and the separate internal distractors."""

import argparse
import hashlib
import json
import struct
import zlib
from io import BytesIO
from pathlib import Path

import numpy as np

from .corpus import ROOT, CorpusError, digest, load_sources, unique_by
from .embeddings import atomic_output, writer_lock
from .paper_passages import fingerprint, write_json

RECEIPT = ROOT / "services/ml/sources/visual-corpus.json"
RENDERS = ROOT / "services/ml/.artifacts/visual"
PRODUCTION = ROOT / "production/tyrannosaurus-rex"
VIEWS = tuple(f"{axis}-{side}" for axis in "xyz" for side in ("positive", "negative"))
DEFAULT_ROLES = ("specimen_mount", "illustrative_life")
STAMP_FIELDS = ("Date", "RenderTime")
NOT_IMPORTED = {"marcel-schanz-tyrant-king": "Blender 5.2.2 rejected required extension KHR_texture_basisu."}
RIGHTS_NOTES = {
    "marcel-schanz-tyrant-king": "Retain original creator and adaptation credits.",
}


def file_hash(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def image_path(parent, view, root=ROOT):
    if view not in VIEWS:
        raise CorpusError("Unknown render view")
    folder = (root / parent["view_directory"]).resolve()
    allowed = (root / "production").resolve() if parent["role"] == "draft_candidate" else (root / "services/ml/.artifacts/visual").resolve()
    path = (folder / f"{view}.png").resolve()
    if not path.is_relative_to(allowed):
        raise CorpusError("Render outside its corpus directory")
    return path


def inspect_render(path, pending=None):
    from PIL import Image

    raw = pending[path] if pending and path in pending else path.read_bytes()
    with Image.open(BytesIO(raw)) as img:
        if img.format != "PNG" or img.size != (768, 768):
            raise CorpusError(f"Unexpected render format or dimensions: {path.name}")
        pixels = np.asarray(img.convert("RGB"), dtype=np.int16)
    background = np.median(pixels[:12, :12], axis=(0, 1))
    foreground = int(np.count_nonzero(np.max(np.abs(pixels - background), axis=2) > 10))
    if foreground < 32:
        raise CorpusError(f"Blank render: {path}")
    return {"sha256": digest(raw), "foreground_pixels": foreground}


def collect_views(parent, folder, geometry, *, studio, pending=None, previous_source=None):
    audit = json.loads((folder / "audit-manifest.json").read_bytes())
    # Older renders record the path used at render time. The mesh digest is checked by collect().
    sources = {str(geometry.relative_to(ROOT))}
    if previous_source is not None:
        sources.add(str(previous_source.relative_to(ROOT)))
    if (set(audit["views"]) != {f"{v}.png" for v in VIEWS} or audit["meshObjects"] < 1
            or audit["source"] not in sources):
        raise CorpusError(f"Incomplete render audit for {parent['id']}")
    if studio and audit.get("profile") != "shape-only-studio-v1":
        raise CorpusError(f"Rerender {parent['id']} using --shape-only")
    parent.update(view_directory=str(folder.relative_to(ROOT)), profile=audit.get("profile", "production-audit"),
                  renderer=audit.get("blender"), mesh_objects=audit["meshObjects"])
    parent["views"] = {view: inspect_render(image_path(parent, view), pending) for view in VIEWS}


def collect(pending=None):
    parents = []
    by_hash = {}
    for taxon, dossier in sorted(load_sources(ROOT).dossiers.items()):
        for key, role in (("evidenceSkeleton", "specimen_mount"), ("illustrativeLife", "illustrative_life")):
            asset = dossier["assets"].get(key)
            if not asset:
                continue
            geometry = ROOT / "public" / asset["url"].lstrip("/")
            sha = file_hash(geometry)
            if sha != asset["sha256"]:
                raise CorpusError(f"Benchmark GLB differs from atlas metadata: {asset['id']}")
            parent = {
                "id": asset["id"], "family_id": asset["id"], "taxon": taxon, "role": role,
                "evidence_status": "Museum mount geometry" if role == "specimen_mount" else "Illustrative reconstruction",
                "geometry": str(geometry.relative_to(ROOT)), "geometry_sha256": sha,
                "license": asset["license"], "attribution": asset["attribution"], "source_url": asset["sourceUrl"],
                "rights_note": RIGHTS_NOTES[asset["id"]], "views": {},
            }
            folder = RENDERS / geometry.stem
            if asset["id"] in NOT_IMPORTED and not (folder / "audit-manifest.json").exists():
                parent["exclusion"] = NOT_IMPORTED[asset["id"]]
            else:
                collect_views(parent, folder, geometry, studio=True, pending=pending)
            parents.append(parent)
            by_hash[sha] = parent
    candidates = PRODUCTION / "candidates"
    for audit_path in sorted(candidates.glob("**/audit/audit-manifest.json")):
        audit = json.loads(audit_path.read_bytes())
        geometry = (ROOT / audit["source"]).resolve()
        if not geometry.is_relative_to(PRODUCTION):
            raise CorpusError("Draft model outside the production packet")
        sha = file_hash(geometry)
        relative = audit_path.parent.parent.relative_to(candidates)
        alias = by_hash.get(sha)
        parent = {
            "id": "draft-" + "-".join(relative.parts),
            "family_id": alias["family_id"] if alias else "draft-" + relative.parts[0],
            "taxon": "tyrannosaurus-rex", "role": "draft_candidate", "evidence_status": "Internal distractor",
            "geometry": str(geometry.relative_to(ROOT)), "geometry_sha256": sha,
            "attribution": alias["attribution"] if alias else "DinoWiki reconstruction production packet",
            "license": alias["license"] if alias else "Redistribution rights unverified",
            "source_url": alias["source_url"] if alias else None,
            "rights_note": alias["rights_note"] if alias else "Internal experiment only.",
        }
        collect_views(parent, audit_path.parent, geometry, studio=False)
        parents.append(parent)
    unique_by(parents, "id")
    body = {"format": 1, "parents": parents}
    return {"corpus_version": fingerprint(body), **body}


def load_manifest(receipt=RECEIPT):
    frozen = json.loads(receipt.read_bytes())
    version = frozen.pop("corpus_version")
    if fingerprint(frozen) != version:
        raise CorpusError("Visual corpus metadata differs from its freeze")
    unique_by(frozen["parents"], "id")
    records = []
    for parent in frozen["parents"]:
        for view in parent["views"]:
            records.append({"id": f"{parent['id']}--{view}", "parent": parent, "view": view,
                            "sha256": parent["views"][view]["sha256"]})
    unique_by(records, "id")
    return version, records


def verified_bytes(row, root=ROOT):
    raw = image_path(row["parent"], row["view"], root).read_bytes()
    if digest(raw) != row["sha256"]:
        raise CorpusError(f"Render bytes differ from the freeze: {row['id']}")
    return raw


def stamp_file(version):
    return RECEIPT.parent / "visual-render-stamps" / f"{version}.json"


def capture_stamps(current):
    from PIL import Image

    entries = {}
    for parent in current["parents"]:
        if parent["role"] not in DEFAULT_ROLES:
            continue
        for view, info in parent["views"].items():
            raw = image_path(parent, view).read_bytes()
            if digest(raw) != info["sha256"]:
                raise CorpusError("A render changed while freezing its metadata")
            with Image.open(BytesIO(raw)) as img:
                entries[f"{parent['id']}--{view}"] = {k: img.text[k] for k in STAMP_FIELDS if k in img.text}
    return {"corpus_version": current["corpus_version"], "views": entries}


def restore_png_stamps(raw, stamps, expected_hash):
    """Restore recorded tEXt fields only. Every byte must then match the original PNG."""
    if (not raw.startswith(b"\x89PNG\r\n\x1a\n") or not isinstance(stamps, dict)
            or not stamps.keys() <= set(STAMP_FIELDS) or not all(isinstance(v, str) for v in stamps.values())):
        raise CorpusError("Invalid Blender PNG or freeze stamp metadata")
    pos = 8
    output = bytearray(raw[:pos])
    while pos < len(raw):
        if len(raw) - pos < 12:
            raise CorpusError("Incomplete PNG chunk header")
        length = struct.unpack_from(">I", raw, pos)[0]
        end = pos + 12 + length
        if end > len(raw):
            raise CorpusError("Incomplete PNG chunk")
        chunk = raw[pos:end]
        if chunk[4:8] == b"tEXt":
            name, _, _ = chunk[8:-4].partition(b"\0")
            key = name.decode("latin-1")
            if key in stamps:
                if zlib.crc32(chunk[4:-4]) != struct.unpack(">I", chunk[-4:])[0]:
                    raise CorpusError("Damaged Blender stamp")
                data = name + b"\0" + stamps[key].encode("latin-1")
                body = b"tEXt" + data
                chunk = struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body))
        output.extend(chunk)
        pos = end
    if digest(output) != expected_hash:
        raise CorpusError("Render differs beyond Blender's recorded date and duration")
    return bytes(output)


def rebuild():
    version, rows = load_manifest()
    pending, prior = {}, {}
    archive = None
    receipt = json.loads(RECEIPT.read_bytes())
    for row in rows:
        if row["parent"]["role"] not in DEFAULT_ROLES:
            continue
        path = image_path(row["parent"], row["view"])
        raw = path.read_bytes()
        current_hash = digest(raw)
        if current_hash == row["sha256"]:
            continue
        if archive is None:
            archive = json.loads(stamp_file(version).read_bytes())
            if archive["corpus_version"] != version:
                raise CorpusError("Render stamps belong to a different image corpus")
        pending[path] = restore_png_stamps(raw, archive["views"][row["id"]], row["sha256"])
        prior[path] = current_hash
    if collect(pending) != receipt:
        raise CorpusError("Regenerated views, model sources or rights differ from the frozen corpus")
    for path, raw in pending.items():
        if file_hash(path) != prior[path]:
            raise CorpusError("A render changed during the rebuild. Retry once rendering finishes.")
        with atomic_output(path) as stream:
            stream.write(raw)
    return len(pending)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("freeze", "build", "verify"))
    args = parser.parse_args()
    if args.action == "freeze":
        with writer_lock(RENDERS):
            current = collect()
            write_json(stamp_file(current["corpus_version"]), capture_stamps(current))
            write_json(RECEIPT, current)
    elif args.action == "build":
        with writer_lock(RENDERS):
            print(f"Restored original PNG stamps in {rebuild()} local views")
    elif collect() != json.loads(RECEIPT.read_bytes()):
        raise CorpusError("Local views differ from the recorded image corpus")
    version, rows = load_manifest()
    print(f"{len(rows)} verified views, {len(set(r['parent']['geometry_sha256'] for r in rows))} distinct GLBs: {version}")
