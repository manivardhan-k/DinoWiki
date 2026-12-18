import hashlib
from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace

import numpy as np
import pytest

from dinowiki_ml import embeddings as emb


class CountingEncoder:
    def __init__(self):
        self.batches = []

    def encode(self, texts, *, query=False):
        self.batches.append((list(texts), query))
        matrix = np.zeros((len(texts), emb.DIMENSIONS), dtype=np.float32)
        for i, text in enumerate(texts):
            matrix[i, sum(text.encode()) % emb.DIMENSIONS] = 1
        return matrix


def manifest(*pairs, version="v1"):
    return {"corpus_version": version, "records": [{"id": key, "search_text": text} for key, text in pairs]}


@pytest.fixture
def local(tmp_path, monkeypatch):
    encoder = CountingEncoder()
    monkeypatch.setattr(emb, "INDEX_ROOT", tmp_path)
    monkeypatch.setattr(emb, "get_encoder", lambda name: encoder)
    return encoder


def test_pooling_ignores_padding_and_bge_uses_the_first_token():
    hidden = np.array([[[2, 0], [0, 2], [-30, 30]]], dtype=np.float32)
    mask = np.array([[1, 1, 0]], dtype=np.int64)
    np.testing.assert_allclose(emb.pool(hidden, mask, "mean"), [[2**-0.5, 2**-0.5]])
    np.testing.assert_allclose(emb.pool(hidden, mask, "cls"), [[1, 0]])


def test_rebuild_reuses_texts_and_scores_follow_manifest_order(local):
    original = manifest(("a", "scales"), ("b", "horn"), ("also-b", "horn"))
    assert emb.load_dense(original) is None
    assert emb.build_dense(original) == 2
    assert emb.build_dense(original) == 0
    reordered = manifest(("b", "horn"), ("a", "scales"))
    assert emb.load_dense(reordered) is None
    assert emb.build_dense(reordered) == 0
    index = emb.load_dense(reordered)
    assert index.scores("scales").tolist() == [0, 1]
    assert local.batches[-1] == (["scales"], True)
    changed = manifest(("b", "horn"), ("a", "scale impressions"), version="v2")
    assert emb.load_dense(changed) is None
    assert emb.build_dense(changed) == 1
    assert local.batches[-1] == (["scale impressions"], False)
    assert emb.load_dense(original) is None


def test_corruption_fails_closed_and_build_repairs_it(tmp_path, local):
    current = manifest(("a", "scales"))
    emb.build_dense(current)
    artifact = tmp_path / "dense-minilm.npz"
    with np.load(artifact, allow_pickle=False) as source:
        metadata, checksum = source["metadata"], source["checksum"]
        vectors = -source["vectors"]
    np.savez(artifact, metadata=metadata, checksum=checksum, vectors=vectors)
    assert emb.load_dense(current) is None
    assert emb.build_dense(current) == 1
    assert emb.load_dense(current).scores("scales").tolist() == [1]
    artifact.write_bytes(b"partial file")
    assert emb.load_dense(current) is None


def test_failed_rebuild_leaves_the_previous_index_available(local, monkeypatch):
    current = manifest(("a", "horn"))
    emb.build_dense(current)

    def fail(texts, *, query=False):
        raise RuntimeError("embedding interrupted")

    monkeypatch.setattr(local, "encode", fail)
    with pytest.raises(RuntimeError, match="interrupted"):
        emb.build_dense(manifest(("a", "new"), version="v2"))
    assert emb.load_dense(current) is not None


def test_concurrent_builds_reuse_one_complete_index(local):
    current = manifest(("a", "scales"), ("b", "horns"))
    with ThreadPoolExecutor(max_workers=2) as pool:
        counts = sorted(pool.map(emb.build_dense, [current, current]))
    assert counts == [0, 2]
    assert emb.load_dense(current).vectors.shape == (2, emb.DIMENSIONS)


def test_offline_encoder_rejects_substituted_tokenizer(tmp_path, monkeypatch):
    monkeypatch.setattr(emb, "MODEL_ROOT", tmp_path)
    folder = emb.model_path("minilm")
    folder.mkdir(parents=True)
    (folder / "model.onnx").write_bytes(b"placeholder")
    (folder / "tokenizer.json").write_bytes(b"untrusted tokenizer")
    with pytest.raises(ValueError, match="invalid checksum: tokenizer.json"):
        emb.get_encoder("minilm")


def test_provisioner_commits_only_sha_verified_files(tmp_path, monkeypatch):
    from io import BytesIO
    from types import SimpleNamespace

    monkeypatch.setattr(emb, "MODEL_ROOT", tmp_path)
    weights, tokenizer = b"test model", b"test tokenizer"
    digest = lambda payload: hashlib.sha256(payload).hexdigest()
    mock_model = replace(emb.MODELS["minilm"], weights_sha256=digest(weights), tokenizer_sha256=digest(tokenizer))
    monkeypatch.setitem(emb.MODELS, "minilm", mock_model)
    responses = iter((b"damaged", weights, tokenizer))
    urls = []

    def open_file(request, timeout):
        urls.append(request.full_url)
        return BytesIO(next(responses))

    monkeypatch.setattr(emb, "build_opener", lambda *_: SimpleNamespace(open=open_file))
    with pytest.raises(ValueError, match="checksum mismatch"):
        emb.provision("minilm")
    assert not (emb.model_path("minilm") / "model.onnx").exists()
    emb.provision("minilm")
    emb.provision("minilm")
    assert len(urls) == 3
    assert all(url.startswith(f"https://huggingface.co/{mock_model.repo}/resolve/{mock_model.revision}/") for url in urls)


@pytest.mark.parametrize("name", ["minilm", "bge"])
def test_provisioned_encoder_runs_offline_and_respects_input_limits(name):
    if not (emb.model_path(name) / "model.onnx").is_file():
        pytest.skip("optional pinned encoder has not been provisioned")
    encoder = emb.get_encoder(name)
    spec = emb.MODELS[name]
    sentence = "Which specimen preserves the frill?"
    np.testing.assert_allclose(
        encoder.encode([sentence], query=True), encoder.encode([spec.query_prefix + sentence]),
        atol=1e-6,
    )
    encoded = encoder.tokenizer.encode("fossil " * 650)
    assert len(encoded.ids) == spec.max_length
    batch = encoder.encode(["short", "a longer fossil description"])
    assert batch.dtype == np.float32 and batch.shape == (2, emb.DIMENSIONS)
    np.testing.assert_allclose(np.linalg.norm(batch, axis=1), [1, 1], atol=1e-5)
    np.testing.assert_allclose(batch[0], encoder.encode(["short"])[0], atol=1e-5)
