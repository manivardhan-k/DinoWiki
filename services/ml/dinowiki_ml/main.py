"""Loopback service for the DinoWiki discovery worktree."""

import asyncio
import os
from functools import cache
from pathlib import Path
from threading import Event, Lock
from time import monotonic

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.trustedhost import TrustedHostMiddleware

from .answers import question_scope
from .contracts import AnswerResult, AskRequest, SearchRequest, SearchResult
from .corpus import CATALOG_INDEX, INDEX, ROOT, digest, index_status, load_sources
from .evidence import resolve
from .reader_answers import PaperIndexUnavailable, PaperSource, answer_question
from .reader_contracts import ReaderRequest, ReaderResponse
from .reader_check import checked_prose
from .reader_facts import FactsUnavailable, load_reader_facts
from .reader_model import ReaderModel, probe_model
from .reader_v2 import ReaderInputs
from .research import research_routes
from .retrieval import BM25, JoinedDense, aggregate, ranked
from .supplements import search_manifest
from .visual_api import image_routes, visual_health


def local_dense(manifest):
    from .embeddings import load_dense
    return load_dense(manifest)


def create_app(root: Path | None = None, target: Path | None = None, *, catalog: bool = False, dense_loader=local_dense,
               reader_mode=None, reader_model=None) -> FastAPI:
    workspace = root if root is not None else ROOT
    target = target or (CATALOG_INDEX if catalog else INDEX)
    app = FastAPI(title="DinoWiki local discovery", version="0.1.0")
    app.include_router(image_routes(workspace, target.parent))
    if catalog:
        app.include_router(research_routes(workspace, target.parent))
    origins = [f"http://{host}:{port}" for host in ("localhost", "127.0.0.1") for port in (3000, 4173, 4175)]
    app.add_middleware(CORSMiddleware, allow_origins=origins, allow_methods=["GET", "POST"],
                       allow_headers=["Content-Type"])
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1", "testserver"])
    cache_lock = Lock()
    sparse_cache = {}
    # The menu always uses the versioned reader. Checked prose is still an
    # explicit experiment on top of its evidence blocks.
    mode_v2 = "verified" if (reader_mode or os.getenv("DINOWIKI_READER_V2")) == "verified" else "extract"
    model_v2 = reader_model if reader_model is not None else ReaderModel()

    def snapshot():
        try:
            sources = load_sources(root, catalog=catalog)
            state, manifest = index_status(sources, target)
            return sources, state, manifest
        except (OSError, ValueError, KeyError, TypeError):
            return None, "source_error", None

    def literature(sources):
        from .paper_passages import literature_manifest
        return literature_manifest(workspace / "services/ml/sources/paper-passages.json",
                                   target.parent / "literature", sources=sources)

    def indexes(*, need_dense=True, expanded=False, papers=False, only_papers=False, allow_missing=False):
        sources, state, manifest = snapshot()
        if manifest is None:
            if allow_missing and sources is not None:
                return sources, sources.version, None, None
            raise HTTPException(503, f"Evidence index is {state}. Rebuild from the atlas sources.")
        if expanded and not only_papers:
            try:
                manifest = search_manifest(manifest, sources, workspace)
            except (OSError, ValueError, KeyError, TypeError) as exc:
                raise HTTPException(503, "Supplementary descriptions are missing or differ from the freeze.") from exc
        manifests = [manifest]
        if papers:
            try:
                articles = literature(sources)
            except (OSError, ValueError, KeyError, TypeError) as exc:
                raise HTTPException(503, "The local paper passage index is unavailable or differs from its freeze.") from exc
            manifests = [articles] if only_papers else [manifest, articles]
        return sources, *build_indexes(manifests, need_dense)

    def build_indexes(manifests, need_dense=True):
        version = manifests[0]["corpus_version"]
        if len(manifests) == 2:
            version = digest(f"{version}\n{manifests[1]['corpus_version']}\n".encode())
        scope = tuple(m.get("scope", "reviewed") for m in manifests)
        with cache_lock:
            if scope not in sparse_cache or sparse_cache[scope][0] != version:
                sparse_cache[scope] = (version, BM25([row for m in manifests for row in m["records"]]))
            sparse = sparse_cache[scope][1]
        dense = dense_loader(manifests[0]) if need_dense else None
        if dense is not None and len(manifests) == 2:
            other = dense_loader(manifests[1])
            dense = JoinedDense(dense, other) if other is not None else None
        return version, sparse, dense

    @app.get("/health")
    def health(probe_visual_encoder: bool = False, probe_reader_model: bool = False):
        sources, state, manifest = snapshot()
        expanded = None
        expansion_status = "unavailable"
        if manifest:
            try:
                expanded = search_manifest(manifest, sources, workspace)
                expansion_status = "ready"
            except FileNotFoundError:
                expansion_status = "missing"
            except (OSError, ValueError, KeyError, TypeError):
                expansion_status = "invalid"
        papers, paper_status = None, "unavailable"
        if manifest:
            try:
                papers = literature(sources)
                paper_status = "ready"
            except FileNotFoundError:
                paper_status = "missing"
            except (OSError, ValueError, KeyError, TypeError):
                paper_status = "invalid"
        facts_v2 = None
        if catalog and sources:
            try:
                facts_v2 = load_reader_facts(workspace, target.with_name("reader-facts.json"), sources)["digest"]
            except FactsUnavailable:
                pass
        used = sorted(getattr(model_v2, "completed", set()))
        pinned = probe_model() if probe_reader_model and isinstance(model_v2, ReaderModel) else None
        return {"index_status": state, "corpus_version": sources.version if sources else None,
                "record_count": len(manifest["records"]) if manifest else 0,
                "keyword_ready": manifest is not None,
                "semantic_ready": manifest is not None and dense_loader(manifest) is not None,
                "supplementary_status": expansion_status,
                "supplementary_version": expanded["supplementary_version"] if expanded else None,
                "supplementary_records": len(expanded["records"]) - len(manifest["records"]) if expanded else 0,
                "discovery_semantic_ready": expanded is not None and dense_loader(expanded) is not None,
                "literature_status": paper_status,
                "literature_version": papers["corpus_version"] if papers else None,
                "literature_records": len(papers["records"]) if papers else 0,
                "literature_semantic_ready": papers is not None and dense_loader(papers) is not None,
                "visual": visual_health(workspace, target.parent, probe_encoder=probe_visual_encoder),
                "generation_ready": False,
                "reader_v2": {"mode": mode_v2, "enabled": catalog,
                              "facts_version": facts_v2, "facts_ready": facts_v2 is not None,
                              "completed_stages": used, "pinned_model_available": pinned,
                              "planner_ready": False,
                              **{f"{stage}_ready": pinned is True and stage in used
                                 for stage in ("writer", "selector", "relevance", "verifier")}}}

    @app.post("/search/text", response_model=SearchResult)
    def search(request: SearchRequest):
        kinds = set(request.filters.record_types or ())
        expanded = request.include_supplementary or request.filters.review_layer == "supplementary" or "description" in kinds
        sources, version, sparse, dense = indexes(need_dense=request.mode != "keyword", expanded=expanded,
                                                  papers="passage" in kinds, only_papers=kinds == {"passage"})
        if request.mode == "semantic" and dense is None:
            raise HTTPException(503, "The semantic index is unavailable. Build it locally.")
        mode = "keyword" if request.mode == "hybrid" and dense is None else request.mode
        requested = {request.filters.taxon_slug}
        if sources.archived_slugs:
            requested.update(question_scope(request.query, sources).named_subjects)

        def visible(row):
            slug = row["taxon_slug"]
            return (slug not in sources.archived_slugs or slug in requested) and request.filters.matches(row)

        hits = ranked(sparse, dense, request.query, mode, visible)
        returned = hits[:request.top_k]
        return {"corpus_version": version, "requested_mode": request.mode, "mode": mode,
                "results": [resolve(hit.row, sources) for hit in returned],
                "taxa": aggregate(returned, request.top_k)}

    def reader_context(*, allow_missing=False):
        sources, _, sparse, dense = indexes(allow_missing=allow_missing)

        @cache
        def papers():
            # Validate papers once per request against the same atlas snapshot.
            if sparse is None:
                return PaperSource()
            try:
                manifest = literature(sources)
            except (OSError, ValueError, KeyError, TypeError):
                # Tier 1 evaluates the two frozen dossiers without paper dependencies.
                if not catalog:
                    return PaperSource()
                from .paper_passages import MASS_REFERENCE, PAPERS
                references = {ref for ref, _, _ in PAPERS.values()} | {MASS_REFERENCE}
                affected = frozenset(slug for slug, row in sources.dossiers.items()
                                     if references.intersection(row["referenceIds"]))
                return PaperSource(unavailable_taxa=affected)
            return PaperSource(index=build_indexes([manifest]))

        return sources, sparse, dense, papers

    @app.post("/ask", response_model=AnswerResult)
    def ask(request: AskRequest):
        try:
            return answer_question(request.query, *reader_context(), research=True)
        except PaperIndexUnavailable as exc:
            raise HTTPException(503, "The paper index is temporarily unavailable. Please try again.") from exc

    def reader_inputs(deadline, canceled):
        sources, sparse, dense, papers = reader_context(allow_missing=True)
        try:
            facts = load_reader_facts(workspace, target.with_name("reader-facts.json"), sources)
        except FactsUnavailable:
            facts = None

        def lookup(query, scope=None):
            return answer_question(query, sources, sparse, dense, papers, scope=scope, selector=None)

        return ReaderInputs(sources, sparse, dense, facts, papers(), lookup, model_v2, canceled, deadline)

    @app.post("/ask/reader/v2", response_model=ReaderResponse)
    async def ask_reader_v2(body: ReaderRequest, request: Request):
        if not catalog:
            raise HTTPException(404, "The reader requires the atlas catalog.")
        deadline = monotonic() + 16
        canceled = Event()

        def prepare():
            inputs = reader_inputs(deadline, canceled)
            parts = inputs.extract(body)
            if mode_v2 == "verified":
                parts = checked_prose(body, parts, inputs)
            return inputs.response(body, parts)

        job = asyncio.create_task(asyncio.to_thread(prepare))
        try:
            while monotonic() < deadline:
                if await request.is_disconnected():
                    raise HTTPException(499, "Reader request canceled.")
                if (await asyncio.wait({job}, timeout=min(.08, max(0, deadline - monotonic()))))[0]:
                    return job.result()
            raise HTTPException(503, "The reader could not produce a response within its deadline.")
        finally:
            canceled.set()
            if not job.done():
                if isinstance(model_v2, ReaderModel):
                    model_v2.cancel(canceled)
                job.cancel()

    return app


app = create_app(catalog=True)
