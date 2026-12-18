import json
import struct
import zlib

import pytest

from dinowiki_ml import visual_corpus as corpus
from dinowiki_ml.corpus import CorpusError, digest


def chunk(kind, data):
    payload = kind + data
    return struct.pack(">I", len(data)) + payload + struct.pack(">I", zlib.crc32(payload))


def image(date, duration, *, shade=100, scene="Audit"):
    return b"".join([
        b"\x89PNG\r\n\x1a\n", chunk(b"IHDR", struct.pack(">IIBBBBB", 1, 1, 8, 0, 0, 0, 0)),
        chunk(b"tEXt", b"Date\0" + date.encode()), chunk(b"tEXt", b"RenderTime\0" + duration.encode()),
        chunk(b"tEXt", b"Scene\0" + scene.encode()), chunk(b"IDAT", zlib.compress(bytes([0, shade]))),
        chunk(b"IEND", b""),
    ])


def test_only_date_and_duration_may_differ_from_the_frozen_png():
    frozen = image("old", "long duration")
    metadata = {"Date": "old", "RenderTime": "long duration"}
    assert corpus.restore_png_stamps(image("new", "fast"), metadata, digest(frozen)) == frozen
    for changed in (image("new", "fast", shade=101), image("new", "fast", scene="Other"),
                    image("new", "fast")[:-2], image("new", "fast") + b"x"):
        with pytest.raises(CorpusError):
            corpus.restore_png_stamps(changed, metadata, digest(frozen))
    with pytest.raises(CorpusError):
        corpus.restore_png_stamps(frozen, {**metadata, "Scene": "Audit"}, digest(frozen))
    with pytest.raises(CorpusError):
        corpus.restore_png_stamps(frozen.replace(b"Date\0old", b"Date\0bad"), metadata, digest(frozen))


def test_rebuild_checks_the_whole_set_before_replacing_any_ignored_render(tmp_path, monkeypatch):
    frozen, regenerated = image("old", "1"), image("new", "2")
    parent = {"role": "specimen_mount"}
    rows = [{"id": view, "parent": parent, "view": view, "sha256": digest(frozen)} for view in ("left", "right")]
    archive = {"corpus_version": "v", "views": {r["id"]: {"Date": "old", "RenderTime": "1"} for r in rows}}
    stamp = tmp_path / "stamp.json"
    stamp.write_text(json.dumps(archive))
    receipt = tmp_path / "manifest.json"
    receipt.write_text('{"version":"v"}')
    paths = [tmp_path / r["id"] for r in rows]
    monkeypatch.setattr(corpus, "RECEIPT", receipt)
    monkeypatch.setattr(corpus, "load_manifest", lambda: ("v", rows))
    monkeypatch.setattr(corpus, "image_path", lambda parent, view: tmp_path / view)
    monkeypatch.setattr(corpus, "stamp_file", lambda version: stamp)
    monkeypatch.setattr(corpus, "collect", lambda pending: {"version": "v"} if all(
        pending.get(p, p.read_bytes()) == frozen for p in paths) else {})
    paths[0].write_bytes(regenerated)
    paths[1].write_bytes(image("new", "2", shade=101))
    with pytest.raises(CorpusError, match="differs beyond"):
        corpus.rebuild()
    assert paths[0].read_bytes() == regenerated
    paths[1].write_bytes(regenerated)
    assert corpus.rebuild() == 2
    assert all(p.read_bytes() == frozen for p in paths)
    assert corpus.rebuild() == 0
