"""Local paired CLIP embeddings of neutral renders and text."""

import argparse
import json
from functools import lru_cache
from importlib.util import find_spec
from io import BytesIO
from threading import Lock

import numpy as np

from .corpus import INDEX, CorpusError
from .embeddings import (
    MODEL_ROOT, atomic_output, checked_bytes, file_identity, provision_files, read_snapshot, snapshot_digest, writer_lock,
)
from .visual_corpus import DEFAULT_ROLES, RECEIPT, file_hash, load_manifest, verified_bytes

REPO = "laion/CLIP-ViT-B-32-laion2B-s34B-b79K"
REVISION = "1a25a446712ba5ee05982a381eed697ef9b435cf"
FOLDER = MODEL_ROOT / "clip" / REVISION
CONFIG = ("open_clip_config.json", "4302a891b495ad0966d1e7eeff102b5f34a3f1e647e57a9198933f862d5f8ba7", 604)
WEIGHTS = ("open_clip_model.safetensors", "ac4f8c4b88af6d963118cbf40ad93176d092abbedfcb752601ae1866352656e6", 605143316)
TARGET = INDEX.parent / "clip-views.npz"
SIGNATURE = f"{REPO}@{REVISION}/open-clip-torch-3.3.0/rgb-224-cosine-v1"
DIMENSIONS = 512
_model_lock = Lock()


def provision():
    provision_files(FOLDER, REPO, REVISION, (CONFIG, WEIGHTS))


class VisualEncoder:
    def __init__(self):
        import open_clip
        import torch

        config = json.loads(checked_bytes(FOLDER / CONFIG[0], CONFIG[1]))
        weights = FOLDER / WEIGHTS[0]
        if weights.stat().st_size != WEIGHTS[2] or file_hash(weights) != WEIGHTS[1]:
            raise CorpusError("CLIP weights do not match the pinned release")
        torch.set_num_threads(2)
        preprocessing = config["preprocess_cfg"]
        model, _, self.transform = open_clip.create_model_and_transforms(
            "ViT-B-32", pretrained=str(weights), device="cpu",
            image_mean=tuple(preprocessing["mean"]), image_std=tuple(preprocessing["std"]),
        )
        self.model = model.eval()
        self.tokenizer = open_clip.get_tokenizer("ViT-B-32")
        self.lock = Lock()

    def images(self, rows):
        import torch
        from PIL import Image

        images = []
        for row in rows:
            with Image.open(BytesIO(verified_bytes(row))) as image:
                images.append(self.transform(image.convert("RGB")))
        with self.lock, torch.inference_mode():
            return self.model.encode_image(torch.stack(images), normalize=True).cpu().numpy()

    def text(self, query):
        import torch

        truncated = len(self.tokenizer.encode(query)) + 2 > self.tokenizer.context_length
        with self.lock, torch.inference_mode():
            vector = self.model.encode_text(self.tokenizer([query]), normalize=True)[0].cpu().numpy()
        return vector, truncated


@lru_cache(maxsize=1)
def _cached_encoder(identities):
    return VisualEncoder()


def get_visual_encoder():
    identities = tuple(file_identity(FOLDER / spec[0]) for spec in (CONFIG, WEIGHTS))
    with _model_lock:
        return _cached_encoder(identities)


def encoder_installed():
    if any(find_spec(package) is None for package in ("open_clip", "torch", "PIL")):
        return False
    try:
        return all((FOLDER / name).stat().st_size == size for name, _, size in (CONFIG, WEIGHTS))
    except OSError:
        return False


def metadata(version, rows):
    return {"encoder": SIGNATURE, "corpus_version": version, "records": [[r["id"], r["sha256"]] for r in rows]}


def load_index(receipt=RECEIPT, target=TARGET):
    version, rows = load_manifest(receipt)
    snapshot = read_snapshot(target, SIGNATURE, DIMENSIONS)
    if snapshot is None or snapshot[0] != metadata(version, rows):
        raise CorpusError("Build the CLIP index for this image corpus")
    return version, rows, snapshot[1]


def build():
    version, rows = load_manifest()
    info = metadata(version, rows)
    with writer_lock(TARGET.parent):
        previous = read_snapshot(TARGET, SIGNATURE, DIMENSIONS)
        if previous is not None and previous[0] == info:
            for row in rows:
                verified_bytes(row)
            return 0
        encoder = get_visual_encoder()
        vectors = np.concatenate([encoder.images(rows[i:i + 4]) for i in range(0, len(rows), 4)])
        if vectors.shape != (len(rows), DIMENSIONS) or not np.allclose(np.linalg.norm(vectors, axis=1), 1, atol=1e-5):
            raise CorpusError("Invalid CLIP image embeddings")
        with atomic_output(TARGET) as stream:
            np.savez(stream, metadata=json.dumps(info), vectors=vectors, checksum=snapshot_digest(info, vectors))
    return len(rows)


def rank_views(rows, vectors, query_vector, roles, limit, *, exclude_id=None, exclude_family=None):
    scores = vectors @ query_vector
    eligible = [i for i, row in enumerate(rows) if row["parent"]["role"] in roles and row["id"] != exclude_id
                and row["parent"]["family_id"] != exclude_family]
    order = sorted(eligible, key=lambda i: (-scores[i], rows[i]["id"]))
    results = []
    for i in order[:limit]:
        row, score = rows[i], float(scores[i])
        parent = row["parent"]
        results.append({"id": row["id"], "parent_id": parent["id"], "family_id": parent["family_id"],
                        "taxon_slug": parent["taxon"], "view": row["view"], "role": parent["role"],
                        "evidence_status": parent["evidence_status"], "source_url": parent["source_url"],
                        "license": parent["license"], "rights_note": parent["rights_note"],
                        "attribution": parent["attribution"], "sha256": row["sha256"], "cosine": score})
    return results


def similar(rows, vectors, image_id, roles, limit, *, leave_family_out=False):
    query_roles = set(DEFAULT_ROLES).union(roles)
    idx = next((i for i, row in enumerate(rows) if row["id"] == image_id and row["parent"]["role"] in query_roles), None)
    if idx is None:
        raise KeyError(image_id)
    family = rows[idx]["parent"]["family_id"] if leave_family_out else None
    return rank_views(rows, vectors, vectors[idx], roles, limit, exclude_id=image_id, exclude_family=family)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    actions = parser.add_subparsers(dest="action", required=True)
    actions.add_parser("provision")
    actions.add_parser("build")
    for name in ("text", "similar"):
        action = actions.add_parser(name)
        action.add_argument("query")
        action.add_argument("--include-drafts", action="store_true")
    args = parser.parse_args()
    if args.action == "provision":
        provision()
    elif args.action == "build":
        print(f"Encoded {build()} new views")
    else:
        version, rows, vectors = load_index()
        roles = (*DEFAULT_ROLES, "draft_candidate") if args.include_drafts else DEFAULT_ROLES
        if args.action == "text":
            vector, truncated = get_visual_encoder().text(args.query)
            results = rank_views(rows, vectors, vector, roles, 5)
        else:
            truncated = False
            results = similar(rows, vectors, args.query, roles, 5)
        print(json.dumps({"corpus_version": version, "query_truncated": truncated, "results": results}, indent=2))


if __name__ == "__main__":
    main()
