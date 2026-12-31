"use client";

import { lazy, Suspense, useEffect, useEffectEvent, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpRight, X } from "lucide-react";
import type { PublicationStatus, SearchTaxon } from "../../lib/content/schemas";
import { getSpeciesDescription } from "../../lib/content/species-descriptions";
import { listTaxa } from "../../lib/content/repository";
import { ResearchName } from "../research/PublicResearch";
import { candidateName } from "../../lib/discovery/research";
import { searchTaxa } from "../../lib/search/search";
import { DiscoveryResults, type DiscoveryAction } from "./DiscoveryResults";
import { answerDinoQuestion, type CatalogAnswer } from "../../lib/search/dino-answers";
import { localReaderAnswers, type LocalReaderPart } from "../../lib/search/reader-parts";
import { DinoAnswerResults } from "./DinoAnswerResults";
import styles from "./DinoSearch.module.css";

interface SearchDialogProps {
  taxa: SearchTaxon[];
  initialQuery?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const examples = ["How big was T. rex?", "Which dinosaurs lived in Africa?", "Did Velociraptor have feathers?"];
const VerifiedReaderAnswer = lazy(() => import("./VerifiedReaderAnswer").then(module => ({ default: module.VerifiedReaderAnswer })));

type SearchSubmission =
  | { kind: "catalog"; answers: CatalogAnswer[] }
  | { kind: "name" }
  | { kind: "reader"; request: number; query: string; local: LocalReaderPart[] }
  | { kind: "research"; request: number; query: string; action: DiscoveryAction };

const statusText: Record<PublicationStatus, string> = {
  reconstruction_available: "3D reconstruction available",
  research_available: "Research record",
  index_only: "Index entry",
};

export function SearchDialog({ taxa, open, onOpenChange, initialQuery = "" }: SearchDialogProps) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const requestSequence = useRef(0);
  const [query, setQuery] = useState(initialQuery);
  const [activeIndex, setActiveIndex] = useState(0);
  const [researchOpen, setResearchOpen] = useState(false);
  const [submission, setSubmission] = useState<SearchSubmission | null>(null);
  const titleId = useId();
  const helpId = useId();
  const listboxId = useId();
  const results = submission && submission.kind !== "research" ? [] : searchTaxa(query, taxa, 8);
  const activeResult = results[activeIndex];
  const candidate = candidateName(query);
  const offerResearch = candidate && !results.some(result => !result.spellingSuggestion);

  function close() {
    setSubmission(null);
    setResearchOpen(false);
    setQuery("");
    setActiveIndex(0);
    onOpenChange(false);
  }

  function choose(slug: string) {
    router.push(`/taxa/${slug}`);
    close();
  }

  function submit(value: string) {
    if (!value.trim()) return;
    const next = answerDinoQuestion(value, taxa);
    if (!("items" in next) && activeResult && value === query && !activeResult.spellingSuggestion &&
        (next.kind === "name" || activeResult.score >= 700)) {
      choose(activeResult.slug);
      return;
    }
    if (next.kind === "name") {
      const named = searchTaxa(value, listTaxa({ includeArchived: true }), 1).find(result => result.score >= 925);
      if (named) {
        choose(named.slug);
        return;
      }
    }
    if ("items" in next) {
      setSubmission({ kind: "catalog", answers: [next] });
      return;
    }
    if (next.kind === "name" || (next.kind === "unsupported" && candidateName(value) &&
        !searchTaxa(value, taxa, 1).some(t => !t.spellingSuggestion))) {
      setSubmission({ kind: "name" });
      return;
    }

    const original = value.trim();
    const local = localReaderAnswers(original, taxa);
    const answers = local.flatMap(part => part.answer ? [part.answer] : []);
    if (answers.length === local.length) {
      setSubmission({ kind: "catalog", answers });
    } else {
      setSubmission({ kind: "reader", request: ++requestSequence.current, query: original, local });
    }
  }

  const runInitial = useEffectEvent(() => { if (initialQuery) submit(initialQuery); });

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !dialog) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const nativeModal = typeof dialog.showModal === "function";
    if (nativeModal) dialog.showModal();
    else dialog.setAttribute("open", "");
    const frame = requestAnimationFrame(() => {
      if (!initialQuery) inputRef.current?.focus();
      runInitial();
    });
    return () => {
      cancelAnimationFrame(frame);
      if (nativeModal && dialog.open) dialog.close();
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, [open, initialQuery]);

  if (!open) return null;

  function moveSelection(step: number) {
    const nextIndex = (activeIndex + step + results.length) % results.length;
    setActiveIndex(nextIndex);
    document.getElementById(`${listboxId}-${results[nextIndex].slug}`)?.scrollIntoView?.({ block: "nearest" });
  }

  function discover(action: DiscoveryAction) {
    setSubmission({ kind: "research", action, request: ++requestSequence.current, query: query.trim() });
  }

  return (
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
        if (event.key === "Escape") {
          event.preventDefault();
          close();
          return;
        }
        if (event.key !== "Tab" || !dialogRef.current) return;
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'a[href], summary, button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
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
      ref={dialogRef}
    >
      <div className="search-dialog__heading">
        <h2 id={titleId}>Ask DinoWiki</h2>
        <button className="text-button" aria-label="Close" onClick={close} type="button">
          <span>Close</span><X aria-hidden size={20} />
        </button>
      </div>

      <label className="sr-only" htmlFor={`${listboxId}-input`}>
        Search dinosaurs
      </label>
      <div className={styles.field}>
        <input
          aria-activedescendant={activeResult ? `${listboxId}-${activeResult.slug}` : undefined}
          aria-autocomplete="list"
          aria-controls={results.length ? listboxId : undefined}
          aria-describedby={helpId}
          aria-expanded={results.length > 0}
          maxLength={500}
          name="atlas-search"
          autoComplete="off"
          className="search-input"
          id={`${listboxId}-input`}
          onChange={(event) => {
            if (resultsRef.current) resultsRef.current.scrollTop = 0;
            setQuery(event.target.value);
            setActiveIndex(0);
            setSubmission(null);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" && results.length > 0) {
              event.preventDefault();
              moveSelection(1);
            } else if (event.key === "ArrowUp" && results.length > 0) {
              event.preventDefault();
              moveSelection(-1);
            } else if (event.key === "Enter") {
              event.preventDefault();
              submit(query);
            }
          }}
          placeholder="Name or question"
          ref={inputRef}
          role="combobox"
          type="search"
          value={query}
        />
        <button type="button" className={`atlas-button atlas-button--primary ${styles.submit}`} disabled={!query.trim()} onClick={() => submit(query)}>Ask</button>
      </div>
      <div className="search-dialog__results" ref={resultsRef}>
        <p className={query.trim() ? "sr-only" : "search-help"} id={helpId}>
          Ask about a dinosaur. If the atlas can’t answer, DinoWiki searches public sources using the name and topic keywords.
        </p>

        {query.trim() === "" ? (
          <div className={styles.examples} aria-label="Example searches">
            {examples.map(example => <button type="button" key={example} onClick={() => {
              setQuery(example);
              setActiveIndex(0);
              submit(example);
              inputRef.current?.focus();
            }}>{example}<ArrowUpRight size={16} aria-hidden /></button>)}
          </div>
        ) : submission?.kind === "catalog" ? (
          submission.answers.length === 1 ? <DinoAnswerResults answer={submission.answers[0]} onNavigate={close} /> :
            <section aria-label="Dinosaur answers" className={styles.answer}>
              {submission.answers.map((answer, index) => <DinoAnswerResults key={index} answer={answer} onNavigate={close} embedded />)}
            </section>
        ) : submission?.kind === "reader" ? (
          <Suspense fallback={<p role="status" className={styles.prompt}>Looking for an answer in the fossil records…</p>}>
            <VerifiedReaderAnswer query={submission.query} request={"r-" + submission.request} local={submission.local}
              key={submission.request} onNavigate={close} />
          </Suspense>
        ) : submission?.kind === "name" ? (
          candidate ? <ResearchName key={candidate} name={candidate} submitted onNavigate={close} /> :
          <p className={styles.prompt} role="status">
            No dinosaur name matched. Try a name or ask a question about a dinosaur.
          </p>
        ) : results.length === 0 ? null : (
          <ul aria-label="Dinosaur results" className="search-results" id={listboxId} role="listbox">
            {results.map((result, index) => {
              const optionId = `${listboxId}-${result.slug}`;
              const availability = result.hasModel ? "3D model available" : getSpeciesDescription(result)
                ? "Species profile"
                : statusText[result.status];
              return (
                <li
                  aria-label={`${result.scientificName}${result.commonName ? `, ${result.commonName}` : ""}. ${availability}`}
                  aria-selected={index === activeIndex}
                  className="search-result"
                  id={optionId}
                  key={result.slug}
                  onClick={() => choose(result.slug)}
                  onMouseEnter={() => setActiveIndex(index)}
                  role="option"
                >
                  <span className="search-result__identity">
                    <strong>{result.spellingSuggestion && "Did you mean "}{result.commonName ?? result.scientificName}{result.spellingSuggestion && "?"}</strong>
                    {result.commonName ? <em>{result.scientificName}</em> : null}
                  </span>
                  <span className={`availability availability--${result.status}`}>
                    {availability}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        {!submission && offerResearch && <ResearchName key={candidate} name={candidate} onNavigate={close} />}
        {query.trim() && (
          <button type="button" className={styles.researchToggle} aria-expanded={researchOpen}
            onClick={() => { setResearchOpen(!researchOpen); if (submission?.kind === "research") setSubmission(null); }}>
            Research tools
          </button>
        )}
        {researchOpen && query.trim() && (
          <div className="discovery-actions">
            <button type="button" onClick={() => discover("search")}>Search evidence</button>
            <button type="button" onClick={() => discover("ask")}>Ask about evidence</button>
            <button type="button" onClick={() => discover("papers")}>Search papers</button>
          </div>
        )}
        {submission?.kind === "research" && <DiscoveryResults action={submission.action} query={submission.query}
          key={submission.request} onNavigate={close} />}
      </div>
    </dialog>
  );
}
