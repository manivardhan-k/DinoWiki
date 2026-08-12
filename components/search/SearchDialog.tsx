"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { PublicationStatus, SearchTaxon } from "../../lib/content/schemas";
import { searchTaxa } from "../../lib/search/search";

interface SearchDialogProps {
  taxa: SearchTaxon[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const statusText: Record<PublicationStatus, string> = {
  reconstruction_available: "3D reconstruction available",
  research_available: "Research dossier available; reconstruction pending",
  index_only: "Indexed; research and reconstruction pending",
};

export function SearchDialog({ taxa, open, onOpenChange }: SearchDialogProps) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const titleId = useId();
  const helpId = useId();
  const listboxId = useId();
  const results = searchTaxa(query, taxa, 8);
  const activeResult = results[activeIndex];

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => {
      cancelAnimationFrame(frame);
      const previousFocus = previousFocusRef.current;
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, [open]);

  if (!open) return null;

  function close() {
    onOpenChange(false);
  }

  function choose(slug: string) {
    router.push(`/taxa/${slug}`);
    onOpenChange(false);
  }

  return (
    <div className="search-overlay" data-testid="search-overlay">
      <dialog
        aria-modal="true"
        aria-describedby={helpId}
        aria-labelledby={titleId}
        className="search-dialog"
        onCancel={(event) => {
          event.preventDefault();
          close();
        }}
        onKeyDown={(event) => {
          if (event.key !== "Tab" || !dialogRef.current) return;
          const focusable = Array.from(
            dialogRef.current.querySelectorAll<HTMLElement>(
              'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
            ),
          );
          const first = focusable[0];
          const last = focusable.at(-1);
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last?.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first?.focus();
          }
        }}
        open
        ref={dialogRef}
      >
        <div className="search-dialog__heading">
          <div>
            <p className="eyebrow">Taxonomic index · {taxa.length} entries</p>
            <h2 id={titleId}>Find a dinosaur</h2>
          </div>
          <button className="text-button" onClick={close} type="button">
            Close <kbd>Esc</kbd>
          </button>
        </div>

        <label className="search-label" htmlFor={`${listboxId}-input`}>
          Search dinosaurs
        </label>
        <input
          aria-activedescendant={activeResult ? `${listboxId}-${activeResult.slug}` : undefined}
          aria-autocomplete="list"
          aria-controls={listboxId}
          aria-describedby={helpId}
          aria-expanded={results.length > 0}
          autoComplete="off"
          className="search-input"
          id={`${listboxId}-input`}
          onChange={(event) => {
            setQuery(event.target.value);
            setActiveIndex(0);
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              close();
            } else if (event.key === "ArrowDown" && results.length > 0) {
              event.preventDefault();
              setActiveIndex((index) => (index + 1) % results.length);
            } else if (event.key === "ArrowUp" && results.length > 0) {
              event.preventDefault();
              setActiveIndex((index) => (index - 1 + results.length) % results.length);
            } else if (event.key === "Enter" && activeResult) {
              event.preventDefault();
              choose(activeResult.slug);
            }
          }}
          placeholder="Try Tyrannosaurus, T. rex, or velocirapter"
          ref={inputRef}
          role="combobox"
          type="search"
          value={query}
        />
        <p className="search-help" id={helpId}>
          Common names, scientific names, and known misspellings are searchable.
        </p>

        {query.trim() === "" ? (
          <div className="search-empty">
            <span className="search-empty__index">A–Z</span>
            <p>Start typing to search the full taxonomic index.</p>
          </div>
        ) : results.length === 0 ? (
          <div className="search-empty" role="status">
            <span className="search-empty__index">0</span>
            <p>No indexed taxa match “{query.trim()}”. Try a genus or common name.</p>
          </div>
        ) : (
          <ul aria-label="Dinosaur results" className="search-results" id={listboxId} role="listbox">
            {results.map((result, index) => {
              const optionId = `${listboxId}-${result.slug}`;
              return (
                <li
                  aria-label={`${result.scientificName}${result.commonName ? `, ${result.commonName}` : ""}. ${statusText[result.status]}`}
                  aria-selected={index === activeIndex}
                  className="search-result"
                  id={optionId}
                  key={result.slug}
                  onClick={() => choose(result.slug)}
                  onMouseEnter={() => setActiveIndex(index)}
                  role="option"
                >
                  <span className="search-result__number">{String(index + 1).padStart(2, "0")}</span>
                  <span className="search-result__identity">
                    <strong>{result.commonName ?? result.scientificName}</strong>
                    {result.commonName ? <em>{result.scientificName}</em> : null}
                  </span>
                  <span className={`availability availability--${result.status}`}>
                    {statusText[result.status]}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </dialog>
    </div>
  );
}
