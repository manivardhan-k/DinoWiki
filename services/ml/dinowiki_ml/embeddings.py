"""Local CPU text embeddings. Only the explicit provision command uses the network."""

import argparse
import fcntl
import hashlib
import json
import os
import tempfile
import threading
from contextlib import contextmanager
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
from zipfile import BadZipFile

import numpy as np

from .corpus import CATALOG_INDEX, INDEX, ROOT, index_status, load_sources

MODEL_ROOT = INDEX.parent.parent / ".models"
INDEX_ROOT = INDEX.parent
DIMENSIONS = 384
BATCH_SIZE = 8
CACHE_VERSION = 1


@dataclass(frozen=True)
class Model:
    repo: str
    revision: str
    weights_sha256: str
    tokenizer_sha256: str
    max_length: int
    pooling: str
    query_prefix: str = ""

    def signature(self) -> str:
        return f"{self.repo}@{self.revision}/{self.pooling}/{self.max_length}/{CACHE_VERSION}"


MODELS = {
    "minilm": Model(
        "sentence-transformers/all-MiniLM-L6-v2", "1110a243fdf4706b3f48f1d95db1a4f5529b4d41",
        "6fd5d72fe4589f189f8ebc006442dbb529bb7ce38f8082112682524616046452",
        "be50c3628f2bf5bb5e3a7f17b1f74611b2561a3a27eeab05e5aa30f411572037", 256, "mean",
    ),
    "bge": Model(
        "BAAI/bge-small-en-v1.5", "5c38ec7c405ec4b44b94cc5a9bb96e735b38267a",
        "828e1496d7fabb79cfa4dcd84fa38625c0d3d21da474a00f08db0f559940cf35",
        "d241a60d5e8f04cc1b2b3e9ef7a4921b27bf526d9f6050ab90f9267a1f9e5c66", 512, "cls",
        "Represent this sentence for searching relevant passages: ",
    ),
}


@contextmanager
def writer_lock(directory: Path):
    directory.mkdir(parents=True, exist_ok=True)
    with (directory / ".embeddings.lock").open("a+b") as handle:
        fcntl.flock(handle, fcntl.LOCK_EX)
        yield


@contextmanager
def atomic_output(path: Path):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as handle:
        pending = Path(handle.name)
        try:
            yield handle
            handle.flush()
            os.fsync(handle.fileno())
            handle.close()
            os.replace(pending, path)
        finally:
            pending.unlink(missing_ok=True)


class HubRedirects(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        target = urlsplit(newurl)
        host = target.hostname or ""
        if target.scheme != "https" or not (
            host == "huggingface.co" or host.endswith((".huggingface.co", ".hf.co"))
        ):
            raise ValueError("unexpected model download redirect")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def model_path(name: str) -> Path:
    return MODEL_ROOT / name / MODELS[name].revision


def provision(name: str) -> None:
    spec = MODELS[name]
    files = (("onnx/model.onnx", spec.weights_sha256, 150_000_000),
             ("tokenizer.json", spec.tokenizer_sha256, 4_000_000))
    provision_files(model_path(name), spec.repo, spec.revision, files)


def provision_files(folder, repo, revision, files):
    opener = build_opener(HubRedirects())
    with writer_lock(folder):
        for filename, expected, size_limit in files:
            path = folder / Path(filename).name
            if path.is_file():
                with path.open("rb") as existing:
                    if hashlib.file_digest(existing, "sha256").hexdigest() == expected:
                        continue
            url = f"https://huggingface.co/{repo}/resolve/{revision}/{filename}"
            request = Request(url, headers={"User-Agent": "DinoWiki-local-model-setup/1"})
            with opener.open(request, timeout=90) as response, atomic_output(path) as output:
                digest = hashlib.sha256()
                while block := response.read(1024 * 1024):
                    if output.tell() + len(block) > size_limit:
                        raise ValueError(f"unexpected download size for {filename}")
                    digest.update(block)
                    output.write(block)
                if digest.hexdigest() != expected:
                    raise ValueError(f"model file checksum mismatch: {filename}")


def file_identity(path: Path) -> tuple[int, int, int, int]:
    stat = path.stat()
    return stat.st_ino, stat.st_size, stat.st_mtime_ns, stat.st_ctime_ns


def checked_bytes(path: Path, expected: str) -> bytes:
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != expected:
        raise ValueError(f"invalid checksum: {path.name}")
    return data


class Encoder:
    def __init__(self, spec: Model, folder: Path):
        import onnxruntime as ort
        from tokenizers import Tokenizer

        ort.disable_telemetry_events()
        options = ort.SessionOptions()
        options.intra_op_num_threads = 2
        options.inter_op_num_threads = 1
        self.spec = spec
        self.lock = threading.Lock()
        self.tokenizer = Tokenizer.from_buffer(checked_bytes(folder / "tokenizer.json", spec.tokenizer_sha256))
        self.tokenizer.enable_truncation(max_length=spec.max_length)
        self.tokenizer.enable_padding(pad_id=self.tokenizer.token_to_id("[PAD]"), pad_token="[PAD]")
        weights = checked_bytes(folder / "model.onnx", spec.weights_sha256)
        self.session = ort.InferenceSession(weights, sess_options=options, providers=["CPUExecutionProvider"])
        self.input_names = [field.name for field in self.session.get_inputs()]

    def encode(self, texts: list[str], *, query: bool = False) -> np.ndarray:
        inputs = [self.spec.query_prefix + text for text in texts] if query else texts
        with self.lock:
            tokens = self.tokenizer.encode_batch(inputs)
            ids = np.asarray([t.ids for t in tokens], dtype=np.int64)
            mask = np.asarray([t.attention_mask for t in tokens], dtype=np.int64)
            types = np.asarray([t.type_ids for t in tokens], dtype=np.int64)
            arrays = {"input_ids": ids, "attention_mask": mask, "token_type_ids": types}
            feed = {name: arrays[name] for name in self.input_names}
            hidden, = self.session.run(["last_hidden_state"], feed)
            return pool(hidden, mask, self.spec.pooling)


def pool(hidden: np.ndarray, mask: np.ndarray, strategy: str) -> np.ndarray:
    if strategy == "cls":
        vectors = hidden[:, 0]
    else:
        weights = mask.astype(np.float32)[:, :, None]
        vectors = (hidden * weights).sum(axis=1) / weights.sum(axis=1)
    norms = np.linalg.norm(vectors, axis=1, keepdims=True)
    if not np.isfinite(norms).all() or np.any(norms == 0):
        raise ValueError("encoder produced a non-finite or zero vector")
    return (vectors / norms).astype(np.float32)


_session_lock = threading.Lock()


@lru_cache(maxsize=2)
def _cached_encoder(name: str, folder: Path, identities: tuple) -> Encoder:
    return Encoder(MODELS[name], folder)


def get_encoder(name: str) -> Encoder:
    folder = model_path(name)
    identities = tuple(file_identity(folder / path) for path in ("model.onnx", "tokenizer.json"))
    with _session_lock:
        return _cached_encoder(name, folder, identities)


def record_keys(manifest: dict) -> list[list[str]]:
    return [[row["id"], hashlib.sha256(row["search_text"].encode()).hexdigest()]
            for row in manifest["records"]]


def snapshot_digest(metadata: dict, vectors: np.ndarray) -> str:
    encoded = json.dumps(metadata, sort_keys=True, separators=(",", ":")).encode()
    digest = hashlib.sha256(encoded)
    digest.update(vectors.tobytes())
    return digest.hexdigest()


def read_snapshot(path: Path, signature: str, dimensions: int = DIMENSIONS) -> tuple[dict, np.ndarray] | None:
    try:
        with np.load(path, allow_pickle=False) as archive:
            metadata = json.loads(archive["metadata"].item())
            vectors = archive["vectors"]
            checksum = archive["checksum"].item()
        if (metadata["encoder"] != signature
                or vectors.dtype != np.float32
                or vectors.shape != (len(metadata["records"]), dimensions)
                or checksum != snapshot_digest(metadata, vectors)):
            return None
        vectors.flags.writeable = False
        return metadata, vectors
    except (OSError, ValueError, KeyError, TypeError, BadZipFile, EOFError):
        return None


def snapshot_path(manifest: dict, name: str) -> Path:
    scope = manifest.get("scope")
    return INDEX_ROOT / (f"dense-{scope}-{name}.npz" if scope else f"dense-{name}.npz")


def build_dense(manifest: dict, name: str = "minilm") -> int:
    """Return the number of distinct texts newly embedded by this build."""
    model = MODELS[name]
    encoder = get_encoder(name)
    target = snapshot_path(manifest, name)
    keys = record_keys(manifest)
    texts = {key[1]: row["search_text"] for key, row in zip(keys, manifest["records"], strict=True)}
    with writer_lock(INDEX_ROOT):
        by_hash = {}
        prior_files = [target]
        earlier_scopes = {
            "discovery": [None],
            "catalog": [None],
            "catalog-discovery": ["discovery", "catalog"],
        }
        prior_files[:0] = [snapshot_path({"scope": scope}, name) for scope in earlier_scopes.get(manifest.get("scope"), [])]
        for path in prior_files:
            previous = read_snapshot(path, model.signature())
            if previous is not None:
                old_meta, old_vectors = previous
                by_hash.update((key[1], vector) for key, vector in zip(old_meta["records"], old_vectors, strict=True))
        needed = [key for key in texts if key not in by_hash]
        for start in range(0, len(needed), BATCH_SIZE):
            batch = needed[start:start + BATCH_SIZE]
            vectors = encoder.encode([texts[key] for key in batch])
            by_hash.update(zip(batch, vectors, strict=True))
        matrix = np.asarray([by_hash[key[1]] for key in keys], dtype=np.float32).reshape(-1, DIMENSIONS)
        metadata = {"encoder": model.signature(), "corpus_version": manifest["corpus_version"], "records": keys}
        with atomic_output(target) as dest:
            np.savez(dest, vectors=matrix, metadata=json.dumps(metadata), checksum=snapshot_digest(metadata, matrix))
    return len(needed)


@dataclass(frozen=True)
class DenseIndex:
    encoder: Encoder
    vectors: np.ndarray

    def scores(self, query: str) -> np.ndarray:
        embedding = self.encoder.encode([query], query=True)[0]
        return self.vectors @ embedding


def load_dense(manifest: dict, model_name: str = "minilm") -> DenseIndex | None:
    """Load only a locally provisioned encoder and a matching, intact ordered index."""
    model = MODELS[model_name]
    snapshot = read_snapshot(snapshot_path(manifest, model_name), model.signature())
    if snapshot is None:
        return None
    metadata, vectors = snapshot
    if metadata["corpus_version"] != manifest["corpus_version"] or metadata["records"] != record_keys(manifest):
        return None
    try:
        encoder = get_encoder(model_name)
    except (OSError, ValueError):
        return None
    return DenseIndex(encoder, vectors)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("provision", "build"))
    parser.add_argument("model", choices=MODELS)
    parser.add_argument("--catalog", action="store_true", help="Use the current atlas research dossiers.")
    scopes = parser.add_mutually_exclusive_group()
    scopes.add_argument("--include-supplementary", action="store_true", help="Build the expanded species search index.")
    scopes.add_argument("--literature", action="store_true", help="Build only the frozen paper passage index.")
    args = parser.parse_args()
    if args.action == "provision":
        if args.include_supplementary or args.literature or args.catalog:
            parser.error("Corpus options apply to build.")
        provision(args.model)
        print(f"{args.model} weights and tokenizer verified")
        return
    if args.literature:
        if args.catalog:
            parser.error("The paper passage build uses its own frozen corpus.")
        from .paper_passages import literature_manifest
        manifest = literature_manifest()
    else:
        sources = load_sources(catalog=args.catalog)
        status, manifest = index_status(sources, CATALOG_INDEX if args.catalog else INDEX)
        if status != "ready":
            option = " --catalog" if args.catalog else ""
            parser.exit(1, f"Evidence manifest is {status}. Run python -m dinowiki_ml.corpus{option} first.\n")
        if args.include_supplementary:
            from .supplements import search_manifest
            manifest = search_manifest(manifest, sources, ROOT)
    count = build_dense(manifest, args.model)
    print(f"{args.model}: {len(manifest['records'])} rows, {count} new text embeddings")


if __name__ == "__main__":
    main()
