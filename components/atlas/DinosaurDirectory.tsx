"use client";

import { ArrowRight, Box, ChevronDown, LayoutGrid, List, Search, ScrollText } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRef, useState, useSyncExternalStore } from "react";
import type { SearchTaxon } from "../../lib/content/schemas";
import { searchTaxa } from "../../lib/search/search";
import { candidateName } from "../../lib/discovery/research";
import { ResearchName, useSavedResearch } from "../research/PublicResearch";
import research from "../research/PublicResearch.module.css";
import s from "../../app/home.module.css";

type Entry = SearchTaxon & { period?: string; diet?: string; region?: string };
const examples = ["How big was T. rex?", "Which dinosaurs lived in Africa?", "Did Velociraptor have feathers?"];
const initialFilters = { name: "", period: "", diet: "", modelsOnly: false, list: false, sort: "Featured" };
const filterEvent = "dinowiki:collection-filters";

function subscribeToFilters(callback: () => void) {
  window.addEventListener(filterEvent, callback);
  window.addEventListener("popstate", callback);
  return () => {
    window.removeEventListener(filterEvent, callback);
    window.removeEventListener("popstate", callback);
  };
}

function readFilters(): string {
  return window.history.state?.dinoWikiCollection ?? "";
}

const readInitialFilters = () => "";

function ask(value: string) {
  window.dispatchEvent(new CustomEvent("dinowiki:ask", { detail: value.trim() }));
}

export function DinosaurDirectory({ taxa }: { taxa: Entry[] }) {
  const nameInput = useRef<HTMLInputElement>(null);
  const stored = useSyncExternalStore(subscribeToFilters, readFilters, readInitialFilters);
  const filters: typeof initialFilters = stored ? JSON.parse(stored) : initialFilters;
  const [typedName, setTypedName] = useState<string | null>(null);
  const { period, diet, modelsOnly, list, sort } = filters;
  const name = typedName ?? filters.name;
  const query = name.trim();
  const question = /\?|^(how|what|where|when|who|why|which|did|was|were|can|is|do|are|does|tell|show)\b/i.test(query);
  const records = useSavedResearch();
  const saved = period || diet || modelsOnly || question ? [] :
    records.filter(page => page.name.toLowerCase().includes(query.toLowerCase()));
  const results = query && !question ? searchTaxa(query, taxa) : null;
  const matches = results ? new Set(results.map(t => t.slug)) : null;
  const candidate = results && !results.some(t => !t.spellingSuggestion) && !saved.length && !period && !diet && !modelsOnly
    ? candidateName(query) : "";
  const shown = taxa.filter(t =>
    (!matches || matches.has(t.slug)) &&
    (!period || t.period?.endsWith(period)) &&
    (!diet || t.diet?.includes(diet)) &&
    (!modelsOnly || t.hasModel)
  );
  if (sort !== "Featured") {
    shown.sort((a, b) => a.scientificName.localeCompare(b.scientificName) * (sort === "A–Z" ? 1 : -1));
  }

  function updateFilters(changes: Partial<typeof initialFilters>) {
    const next = JSON.stringify({ ...filters, name, ...changes });
    if (next === stored) return;
    // Keep each collection entry independent when the user goes Back or Forward.
    window.history.replaceState({ ...window.history.state, dinoWikiCollection: next }, "");
    window.dispatchEvent(new Event(filterEvent));
  }

  function clearFilters() {
    updateFilters({ name: "", period: "", diet: "", modelsOnly: false });
    setTypedName(null);
    nameInput.current?.focus({ preventScroll: true });
  }

  return (
    <section className={s.collection} id="dinosaur-index" aria-labelledby="collection-title">
      <h1 id="collection-title">The Dinosaur Collection</h1>
      <form role="search" className={s.search} onSubmit={event => {
        event.preventDefault();
        updateFilters({});
        ask(query);
      }}>
        <Search aria-hidden size={23} strokeWidth={1.7} />
        <input ref={nameInput} type="search" aria-label="Search by name or ask a question" value={name}
          onChange={e => setTypedName(e.target.value)}
          onBlur={() => { if (typedName !== null) { updateFilters({}); setTypedName(null); } }}
          placeholder="Search or ask a question" maxLength={500} />
        <button aria-label="Ask DinoWiki" type="submit">
          <span>Ask<span className={s.askSuffix}> DinoWiki</span></span> <ArrowRight aria-hidden size={20} />
        </button>
      </form>
      <div className={s.examples}>
        Try asking
        {examples.map(q => <button key={q} onClick={() => ask(q)}>{q}</button>)}
      </div>

      <div className={s.bar}>
        <div className={s.filters}>
          <label className={s.select}>
            <select aria-label="Geological period" value={period} onChange={e => updateFilters({ period: e.target.value })}>
              <option value="">All periods</option>
              {["Triassic", "Jurassic", "Cretaceous"].map(p => <option key={p}>{p}</option>)}
            </select>
            <ChevronDown aria-hidden size={15} />
          </label>
          <label className={s.select}>
            <select aria-label="Diet" value={diet} onChange={e => updateFilters({ diet: e.target.value })}>
              <option value="">All diets</option>
              <option value="plant">Plant eaters</option>
              <option value="meat">Meat eaters</option>
              <option value="mixed">Mixed diet</option>
            </select>
            <ChevronDown aria-hidden size={15} />
          </label>
          <label className={s.check}>
            <input type="checkbox" checked={modelsOnly} aria-label="With 3D model" onChange={e => updateFilters({ modelsOnly: e.target.checked })} />
            <span>With 3D model</span><span>3D model</span>
          </label>
        </div>
        <div className={s.view}>
          <div className={s.count}>
            <span aria-live="polite">{shown.length} species</span>
            {(period || diet || modelsOnly || matches) && (
              <button className={s.clear} onClick={clearFilters} aria-label="Clear filters">Clear</button>
            )}
          </div>
          <label className={s.select}>
            <select aria-label="Sort" value={sort} onChange={e => updateFilters({ sort: e.target.value })}>
              <option>Featured</option><option>A–Z</option><option>Z–A</option>
            </select>
            <ChevronDown aria-hidden size={15} />
          </label>
          <button aria-label="Grid view" aria-pressed={!list} onClick={() => updateFilters({ list: false })}>
            <LayoutGrid aria-hidden size={19} />
          </button>
          <button aria-label="List view" aria-pressed={list} onClick={() => updateFilters({ list: true })}>
            <List aria-hidden size={21} />
          </button>
        </div>
      </div>

      {candidate && <ResearchName key={candidate} name={candidate} />}
      {shown.length === 0 && !candidate && !saved.length && (
        <div className={s.empty}>
          <h2>No matching species</h2>
          <p>Try a different name or <button className={s.clear} onClick={clearFilters}>clear the filters</button>.</p>
        </div>
      )}
      <ul className={list ? s.list : s.gallery}>
        {shown.map((t, i) => (
          <li className={t.hasModel ? undefined : s.evidence} key={t.slug}>
            <Link href={"/taxa/" + t.slug} prefetch={false}>
              <div className={s.plate}>
                {t.hasModel ? (
                  <>
                    <Image src={"/gallery/" + t.slug + ".webp"} alt="" fill unoptimized loading={i < 3 ? "eager" : "lazy"} />
                    <span><Box aria-hidden size={16} strokeWidth={1.6} /> 3D</span>
                  </>
                ) : (
                  <><ScrollText aria-hidden size={32} strokeWidth={1.25} /> Research record</>
                )}
              </div>
              <div className={s.caption}>
                <h2>{t.scientificName}</h2>
                <p>
                  {t.period && <span>{t.period}</span>}
                  {t.region && <span>{t.region}</span>}
                </p>
              </div>
              <ArrowRight className={s.arrow} aria-hidden size={20} />
            </Link>
          </li>
        ))}
      </ul>
      {saved.length > 0 && <section className={research.saved} aria-labelledby="saved-title">
        <h2 id="saved-title">Saved research</h2>
        <p>Pages created on this device from public sources. These haven’t been reviewed for the atlas.</p>
        {saved.map(page => <Link key={page.slug} href={"/research/" + page.slug} prefetch={false}>
          {page.name} <ArrowRight aria-hidden size={18} />
        </Link>)}
      </section>}
      {shown.some(t => t.hasModel) && <p className={s.credits}><Link href="/models/credits">Model and image credits</Link></p>}
    </section>
  );
}
