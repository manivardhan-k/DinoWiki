"""Internal, loopback-only visual retrieval routes."""

from functools import lru_cache
from typing import Literal

from fastapi import APIRouter, HTTPException, Response
from pydantic import Field

from .contracts import Query, Request
from .embeddings import file_identity
from .visual_corpus import DEFAULT_ROLES, file_hash, image_path, load_manifest, verified_bytes
from .visual_embeddings import SIGNATURE, encoder_installed, get_visual_encoder, load_index, rank_views, similar

Role = Literal["specimen_mount", "illustrative_life", "draft_candidate"]


class ImageRequest(Request):
    roles: list[Role] = Field(default_factory=lambda: list(DEFAULT_ROLES), min_length=1, max_length=3)
    top_k: int = Field(5, ge=1, le=20, strict=True)


class ImageTextRequest(ImageRequest):
    query: Query


class ImageSimilarRequest(ImageRequest):
    image_id: str = Field(min_length=1, max_length=180)
    leave_family_out: bool = False


@lru_cache(maxsize=256)
def _image_digest(path, identity):
    """A replaced or edited file gets a new stat identity and a fresh hash."""
    return file_hash(path)


def visual_health(root, directory, *, probe_encoder=False):
    status = {"index_status": "missing", "corpus_version": None, "view_count": 0,
              "image_status": "unchecked", "similar_ready": False, "text_status": "unavailable"}
    target = directory / "clip-views.npz"
    try:
        target.stat()
        version, rows, _ = load_index(root / "services/ml/sources/visual-corpus.json", target)
    except FileNotFoundError:
        return status
    except (OSError, ValueError, KeyError, TypeError):
        return {**status, "index_status": "invalid"}
    status.update(index_status="ready", corpus_version=version, view_count=len(rows))
    try:
        for row in rows:
            path = image_path(row["parent"], row["view"], root)
            if _image_digest(path, file_identity(path)) != row["sha256"]:
                return {**status, "image_status": "invalid"}
    except FileNotFoundError:
        return {**status, "image_status": "missing"}
    except (OSError, ValueError, KeyError, TypeError):
        return {**status, "image_status": "invalid"}
    status.update(image_status="verified", similar_ready=True)
    if encoder_installed():
        status["text_status"] = "installed"
        if probe_encoder:
            try:
                get_visual_encoder().text("shape")
                status["text_status"] = "ready"
            except (OSError, ValueError, ImportError, RuntimeError):
                status["text_status"] = "unavailable"
    return status


def image_routes(root, directory):
    router = APIRouter()
    receipt = root / "services/ml/sources/visual-corpus.json"
    target = directory / "clip-views.npz"

    def unavailable():
        return HTTPException(503, "The local image corpus or CLIP index is unavailable. Verify the visual setup.")

    def checked_index():
        try:
            return load_index(receipt, target)
        except (OSError, ValueError, KeyError, TypeError):
            raise unavailable() from None

    def png(row):
        try:
            return verified_bytes(row, root)
        except (OSError, ValueError, KeyError, TypeError):
            raise unavailable() from None

    def response(version, rows, results, truncated=False):
        by_id = {row["id"]: row for row in rows}
        for result in results:
            png(by_id[result["id"]])
        return {"corpus_version": version, "encoder": SIGNATURE, "query_truncated": truncated, "results": results}

    @router.post("/search/images/text")
    def text(request: ImageTextRequest):
        version, rows, vectors = checked_index()
        try:
            vector, truncated = get_visual_encoder().text(request.query)
        except (OSError, ValueError, ImportError, RuntimeError):
            raise unavailable() from None
        hits = rank_views(rows, vectors, vector, request.roles, request.top_k)
        return response(version, rows, hits, truncated)

    @router.post("/search/images/similar")
    def view(request: ImageSimilarRequest):
        version, rows, vectors = checked_index()
        try:
            results = similar(rows, vectors, request.image_id, request.roles, request.top_k,
                              leave_family_out=request.leave_family_out)
        except KeyError:
            raise HTTPException(404, "Image ID is unavailable for these roles.") from None
        png(next(row for row in rows if row["id"] == request.image_id))
        return response(version, rows, results)

    @router.get("/images/{image_id}")
    def image(image_id: str, include_drafts: bool = False):
        try:
            _, rows = load_manifest(receipt)
        except (OSError, ValueError, KeyError, TypeError):
            raise unavailable() from None
        row = next((r for r in rows if r["id"] == image_id), None)
        if row is None or (row["parent"]["role"] not in DEFAULT_ROLES and not include_drafts):
            raise HTTPException(404, "Unknown image ID.")
        return Response(png(row), media_type="image/png", headers={"ETag": f'"{row["sha256"]}"'})

    return router
