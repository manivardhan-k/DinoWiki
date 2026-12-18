import base64
import json

import numpy as np
from fastapi.testclient import TestClient

from dinowiki_ml import visual_api
from dinowiki_ml.corpus import digest
from dinowiki_ml.embeddings import snapshot_digest
from dinowiki_ml.main import create_app
from dinowiki_ml.paper_passages import fingerprint, write_json
from dinowiki_ml.visual_corpus import load_manifest
from dinowiki_ml.visual_embeddings import DIMENSIONS, metadata


def test_image_routes_verify_source_filter_roles_and_exclude_an_entire_family(tmp_path, monkeypatch):
    raw = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+rTOkAAAAASUVORK5CYII=")
    parents = []
    for name, role, family in (("mount", "specimen_mount", "one"), ("alias", "draft_candidate", "one"),
                               ("life", "illustrative_life", "two")):
        prefix = "production" if role == "draft_candidate" else "services/ml/.artifacts/visual"
        relative = f"{prefix}/{name}"
        p = tmp_path / relative
        p.mkdir(parents=True)
        (p / "x-positive.png").write_bytes(raw)
        parents.append({"id": name, "family_id": family, "role": role, "taxon": "example",
                        "license": "Fixture license", "rights_note": "Fixture", "attribution": "Test",
                        "source_url": None, "evidence_status": "Fixture", "view_directory": relative,
                        "views": {"x-positive": {"sha256": digest(raw)}}})
    frozen = {"format": 1, "parents": parents}
    receipt = tmp_path / "services/ml/sources/visual-corpus.json"
    write_json(receipt, {"corpus_version": fingerprint(frozen), **frozen})
    version, rows = load_manifest(receipt)
    info = metadata(version, rows)
    vectors = np.zeros((3, DIMENSIONS), dtype=np.float32)
    vectors[0, 0] = vectors[1, 0] = vectors[2, 1] = 1
    target = tmp_path / "index/clip-views.npz"
    target.parent.mkdir()
    np.savez(target, vectors=vectors, metadata=json.dumps(info), checksum=snapshot_digest(info, vectors))
    client = TestClient(create_app(tmp_path, target.parent / "tier1.json"))

    def health(probe=False):
        reply = client.get("/health", params={"probe_visual_encoder": probe})
        assert reply.status_code == 200
        return reply.json()["visual"]

    def broken_encoder():
        raise RuntimeError("optional model could not load")

    monkeypatch.setattr(visual_api, "encoder_installed", lambda: False)
    assert health() == {"index_status": "ready", "corpus_version": version, "view_count": 3,
                        "image_status": "verified", "similar_ready": True, "text_status": "unavailable"}
    monkeypatch.setattr(visual_api, "encoder_installed", lambda: True)
    monkeypatch.setattr(visual_api, "get_visual_encoder", broken_encoder)
    assert health()["text_status"] == "installed"
    assert health(probe=True)["text_status"] == "unavailable"
    assert client.post("/search/images/similar", json={"image_id": "mount--x-positive"}).is_success
    assert client.post("/search/images/text", json={"query": "mount"}).status_code == 503
    monkeypatch.setattr(visual_api, "get_visual_encoder", lambda: type("Encoder", (), {"text": lambda self, q: (vectors[0], True)})())
    assert health(probe=True)["text_status"] == "ready"
    text = client.post("/search/images/text", json={"query": "mount"}).json()
    assert [r["parent_id"] for r in text["results"]] == ["mount", "life"]
    assert text["query_truncated"] and text["results"][0]["license"] == "Fixture license"
    request = {"image_id": "mount--x-positive", "roles": ["draft_candidate", "illustrative_life"]}
    hits = client.post("/search/images/similar", json=request).json()["results"]
    assert [r["parent_id"] for r in hits] == ["alias", "life"]
    hits = client.post("/search/images/similar", json={**request, "leave_family_out": True}).json()["results"]
    assert [r["parent_id"] for r in hits] == ["life"]
    assert client.post("/search/images/similar", json={"image_id": "alias--x-positive"}).status_code == 404
    assert client.post("/search/images/text", json={"query": "  "}).status_code == 422
    assert client.post("/search/images/text", json={"query": "mount", "roles": ["unrecognized"]}).status_code == 422
    assert client.get("/images/alias--x-positive").status_code == 404
    assert client.get("/images/alias--x-positive?include_drafts=true").content == raw
    assert client.get("/images/mount--x-positive").headers["etag"] == f'"{digest(raw)}"'
    mount_path = tmp_path / parents[0]["view_directory"] / "x-positive.png"
    mount_path.write_bytes(raw[::-1])
    assert health()["image_status"] == "invalid"
    assert not health()["similar_ready"]
    assert client.get("/images/mount--x-positive").status_code == 503
    assert client.post("/search/images/text", json={"query": "mount"}).status_code == 503
    mount_path.unlink()
    assert health()["image_status"] == "missing"
    target.write_bytes(b"damaged")
    assert client.post("/search/images/similar", json=request).status_code == 503
    assert health()["index_status"] == "invalid"
    target.unlink()
    assert health()["index_status"] == "missing"
