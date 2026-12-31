"""Local, unreviewed evidence. No writes to the frozen atlas or its embeddings."""
from contextlib import closing
from datetime import datetime, timezone
from functools import cache
import os
from pathlib import Path
import re
import sqlite3
from threading import BoundedSemaphore, Lock

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field, StrictBool

from .corpus import load_sources
from .research_profile import build_profile
from .research_search import focus, identify, retrieve
from .research_sources import collect


class Lookup(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    query: str = Field(min_length=3, max_length=500)
    subject: str | None = Field(default=None, max_length=90, pattern=r"^[a-z]+(-[a-z]+)*$")


class CreatePage(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(pattern=r"^[a-zA-Z]{2,38}( [a-zA-Z]{2,38})?$")
    confirmed: StrictBool


def connect(path):
    path.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(path)
    db.row_factory = sqlite3.Row
    db.executescript("""
      CREATE TABLE IF NOT EXISTS pages(slug TEXT PRIMARY KEY, name TEXT UNIQUE, created TEXT);
      CREATE VIRTUAL TABLE IF NOT EXISTS passages USING fts5(
          subject UNINDEXED, kind UNINDEXED, body, source UNINDEXED, url UNINDEXED,
          credit UNINDEXED, accessed UNINDEXED, tokenize='porter unicode61'
      );
    """)
    return db


def index(db, name, rows):
    previous = {(r["url"], r["body"]) for r in db.execute(
        "SELECT url, body FROM passages WHERE subject=?", (name,))}
    day = datetime.now(timezone.utc).date().isoformat()
    with db:
        for row in rows:
            if (row.url, row.body) in previous:
                continue
            previous.add((row.url, row.body))
            db.execute("INSERT INTO passages VALUES (?,?,?,?,?,?,?)",
                       (name, row.kind, row.body, row.source, row.url, row.credit, day))


def profile(db, slug):
    saved = db.execute("SELECT * FROM pages WHERE slug=?", (slug,)).fetchone()
    if not saved:
        raise HTTPException(404, "No saved research for that name.")
    rows = db.execute("SELECT * FROM passages WHERE subject=? ORDER BY rowid", (saved["name"],)).fetchall()
    return build_profile(saved, rows)


def research_routes(root: Path, storage: Path):
    router = APIRouter(prefix="/research")
    path = Path(os.getenv("DINOWIKI_RESEARCH_DB") or storage / "research.sqlite3")
    # Serialize only overlapping names, with a hard bound on simultaneous lookups.
    locks = [Lock() for _ in range(64)]
    slots = BoundedSemaphore(3)

    @cache
    def sources():
        return load_sources(root, catalog=True)

    def lookup(db, name, keywords, known):
        cached = db.execute("SELECT 1 FROM passages WHERE subject=? LIMIT 1", (name,)).fetchone()
        if not slots.acquire(timeout=1):
            raise HTTPException(503, "Research is busy. Please try again.")
        try:
            findings = collect(name, keywords, known=known or bool(cached), fresh=not cached)
        finally:
            slots.release()
        if findings.confirmed:
            index(db, name, findings.records)
        return findings

    @router.post("/ask")
    def ask(request: Lookup):
        query = request.query
        if re.search(r"@|https?://|\d{6,}", query, re.I):
            return {"status": "clarify"}
        with closing(connect(path)) as db:
            found = identify(query, request.subject, sources(), [r[0] for r in db.execute("SELECT name FROM pages")])
            if not found:
                return {"status": "clarify"}
            name, text, known = found
            topic = focus(text)
            if not topic.field and not topic.concepts:
                return {"status": "clarify"}
            with locks[hash(name) % len(locks)]:
                match = retrieve(db, name, topic, query)
                cached = match is not None
                if not cached:
                    result = lookup(db, name, topic.keywords, known)
                    match = retrieve(db, name, topic, query)
                    if not match:
                        return {"status": "unavailable" if result.unavailable else "no_match"}
                page = db.execute("SELECT slug FROM pages WHERE name=?", (name,)).fetchone()
                return {"status": "answered", "cached": cached, "evidence": dict(match),
                        "page": page[0] if page else None, "can_create": not known and not page}

    @router.get("/pages")
    def pages():
        with closing(connect(path)) as db:
            return [dict(row) for row in db.execute("SELECT * FROM pages ORDER BY name")]

    @router.get("/pages/{slug}")
    def read_page(slug: str):
        with closing(connect(path)) as db:
            return profile(db, slug)

    @router.post("/pages")
    def create_page(request: CreatePage):
        if not request.confirmed:
            raise HTTPException(422, "Please confirm before researching a new dinosaur.")
        name = request.name.capitalize()
        slug = name.lower().replace(" ", "-")
        for key, taxon in sources().taxa.items():
            labels = [taxon["scientificName"], taxon["scientificName"].split()[0],
                      taxon.get("commonName"), *taxon.get("aliases", [])]
            if any(s and name.lower() == s.lower() for s in labels):
                return {"status": "atlas", "slug": key}
        with locks[hash(name) % len(locks)], closing(connect(path)) as db:
            if db.execute("SELECT 1 FROM pages WHERE slug=?", (slug,)).fetchone():
                return {"status": "saved", "slug": slug}
            rows = db.execute("SELECT DISTINCT kind FROM passages WHERE subject=?", (name,)).fetchall()
            if not rows:
                result = lookup(db, name, (), False)
                if not result.confirmed:
                    return {"status": "unavailable" if result.unavailable else "no_match"}
                rows = db.execute("SELECT DISTINCT kind FROM passages WHERE subject=?", (name,)).fetchall()
            if len(rows) < 2 or not any(row[0] in ("Group", "Classification") for row in rows):
                return {"status": "no_match"}
            with db:
                db.execute("INSERT OR IGNORE INTO pages VALUES (?,?,?)",
                           (slug, name, datetime.now(timezone.utc).date().isoformat()))
            return {"status": "saved", "slug": slug}

    return router
