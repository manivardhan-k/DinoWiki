"use client";

import { Check, ChevronDown, Search } from "lucide-react";
import Link from "next/link";
import { useRef, useState, type CSSProperties } from "react";
import type { SearchTaxon } from "../../lib/content/schemas";
import { searchTaxa } from "../../lib/search/search";
import styles from "../../app/home.module.css";

const periods = [
  { label: "Triassic", start: 252, end: 201 },
  { label: "Jurassic", start: 201, end: 143 },
  { label: "Cretaceous", start: 143, end: 66 },
] as const;

const periodColumns = periods.map(({ start, end }) => `minmax(0, ${start - end}fr)`).join(" ");

type Period = (typeof periods)[number]["label"];
type DirectoryTaxon = SearchTaxon & { period?: string };

export function DinosaurDirectory({ taxa }: { taxa: DirectoryTaxon[] }) {
  const [name, setName] = useState("");
  const [modelsOnly, setModelsOnly] = useState(false);
  const [period, setPeriod] = useState<Period | null>(null);
  const periodHeading = useRef<HTMLHeadingElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const normalizedName = name.trim();
  const nameMatches = normalizedName ? new Set(searchTaxa(normalizedName, taxa).map(({ slug }) => slug)) : null;
  const shown = taxa.filter((taxon) => (
    (!nameMatches || nameMatches.has(taxon.slug)) &&
    (!modelsOnly || taxon.hasModel) &&
    (!period || taxon.period?.endsWith(period))
  ));
  const modelCount = taxa.filter(({ hasModel }) => hasModel).length;
  const filtersActive = Boolean(normalizedName || modelsOnly || period);

  function choosePeriod(value: Period) {
    setPeriod((current) => current === value ? null : value);
    periodHeading.current?.scrollIntoView({ block: "start" });
  }

  function clearFilters() {
    setName("");
    setModelsOnly(false);
    setPeriod(null);
    nameInput.current?.focus({ preventScroll: true });
  }

  return (
    <>
      <section className={styles.periodSection} aria-labelledby="period-heading">
        <div className={styles.periodHeader}>
          <h2 id="period-heading" ref={periodHeading}>Browse by period</h2>
          <a href="https://stratigraphy.org/chart/">Geologic time scale</a>
        </div>
        <div aria-labelledby="period-heading" className={styles.periodTrack} role="group"
          style={{ "--period-columns": periodColumns } as CSSProperties}>
          {periods.map(({ label, start, end }) => {
            const selected = period === label;
            const Indicator = selected ? Check : ChevronDown;
            return (
              <button aria-controls="dinosaur-index" aria-pressed={selected} className={styles.periodOption}
                key={label} onClick={() => choosePeriod(label)} type="button">
                <span>{label}</span>
                <small>{start}–{end} million years ago</small>
                <Indicator aria-hidden="true" size={18} />
              </button>
            );
          })}
        </div>
      </section>
      <section className={styles.index} id="dinosaur-index" aria-labelledby="index-heading" tabIndex={-1}>
        <div className={styles.indexHeading}>
          <div>
            <h2 id="index-heading">Dinosaurs A–Z</h2>
            <p>{taxa.length} research records, {modelCount} with 3D models</p>
          </div>
          <div className={styles.filters}>
            <label className={styles.filterField}>
              Filter by name
              <span>
                <Search aria-hidden="true" size={17} strokeWidth={1.75} />
                <input
                  autoComplete="off"
                  maxLength={100}
                  name="dinosaur-name"
                  onChange={(event) => setName(event.target.value)}
                  placeholder="e.g. Triceratops…"
                  ref={nameInput}
                  type="search"
                  value={name}
                />
              </span>
            </label>
            <label className={styles.filterCheck}>
              <input checked={modelsOnly} onChange={(event) => setModelsOnly(event.target.checked)} type="checkbox" />
              With 3D models
            </label>
          </div>
        </div>
        <div className={styles.resultsMeta}>
          <p aria-live="polite" className={styles.resultCount}>
            {filtersActive && `${shown.length} ${shown.length === 1 ? "record" : "records"}${period ? ` · ${period}` : ""}`}
          </p>
          {filtersActive && <button className={styles.clearFilters} onClick={clearFilters} type="button">Clear filters</button>}
        </div>
        {shown.length ? (
          <ul className={styles.directory}>
            {shown.map((taxon) => (
              <li key={taxon.slug}>
                <Link href={`/taxa/${taxon.slug}`} prefetch={false}>
                  <em>{taxon.scientificName}</em>
                  {taxon.hasModel && <small>3D model</small>}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <div className={styles.empty}>
            <p>No dinosaurs match these filters.</p>
          </div>
        )}
      </section>
    </>
  );
}
