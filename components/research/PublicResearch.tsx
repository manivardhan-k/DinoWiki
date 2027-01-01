"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowUpRight, ArrowRight, LoaderCircle } from "lucide-react";
import { researchName, researchQuestion, savedResearch, type ResearchSource, type ResearchAnswer, type ResearchRecord } from "../../lib/discovery/research";
import s from "./PublicResearch.module.css";

export function useSavedResearch(enabled = true) {
  const [records, setRecords] = useState<ResearchRecord[]>([]);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const refresh = () => {
      void savedResearch(controller.signal).then(pages => {
        if (!controller.signal.aborted) setRecords(pages);
      }).catch(() => {}); // The reviewed collection also works without the reader.
    };
    refresh();
    window.addEventListener("dinowiki:saved", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      controller.abort();
      window.removeEventListener("dinowiki:saved", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [enabled]);
  return records;
}

export function Source({ row }: { row: ResearchSource }) {
  return <div className={s.source}>
    <a href={row.url} rel="noreferrer" target="_blank">{row.source} <ArrowUpRight size={14} aria-hidden /></a>
    <span>{row.credit.startsWith("Wikipedia contributors") ?
      <>Wikipedia contributors · <a href="https://creativecommons.org/licenses/by-sa/4.0/" rel="noreferrer" target="_blank">CC BY-SA 4.0</a></>
      : row.credit} · Accessed <time dateTime={row.accessed}>{row.accessed}</time></span>
  </div>;
}

function Busy({ children }: { children: ReactNode }) {
  return <p className={s.busy}><LoaderCircle size={17} aria-hidden />{children}</p>;
}

function OpenPage({ href, name, onNavigate }: { href: string; name: string; onNavigate?: () => void }) {
  return <Link href={href} prefetch={false} className="atlas-text-link" onClick={onNavigate}>
    View {name} <ArrowRight size={17} aria-hidden />
  </Link>;
}

type NameProps = { name: string; onNavigate?: () => void; submitted?: boolean; fromAnswer?: boolean };

export function ResearchName({ name, onNavigate, submitted, fromAnswer }: NameProps) {
  const saved = useSavedResearch(Boolean(submitted));
  const [state, setState] = useState<"ready" | "loading" | "dismissed" | "no_match" | "unavailable">("ready");
  const [href, setHref] = useState("");
  const existing = saved.find(record => record.name === name);
  async function create() {
    setState("loading");
    try {
      const result = await researchName(name);
      if ("slug" in result) {
        setHref((result.status === "saved" ? "/research/" : "/taxa/") + result.slug);
        window.dispatchEvent(new Event("dinowiki:saved"));
      } else setState(result.status);
    } catch {
      setState("unavailable");
    }
  }
  if (href || existing) return <div className={s.note} role="status">
    <p>{href ? "Your record is ready." : "Saved research"}</p>
    <OpenPage href={href || "/research/" + existing?.slug} name={name} onNavigate={onNavigate} />
  </div>;
  if (state === "dismissed") return <p className={s.note} role="status">No page was created.</p>;
  if (state === "loading") return <div role="status"><Busy>Checking the name and gathering sources. You can return to the collection while this runs.</Busy></div>;
  if (state === "no_match") return <p className={s.note} role="status">
    I couldn’t confirm {name} as a dinosaur in the available records. Check the spelling or try a genus name. No page was created.
  </p>;
  return <div className={s.note}>
    <h3>{fromAnswer ? "Save a research page for" : "Research"} {name}?</h3>
    <p>{fromAnswer ? "Save these findings in your local collection." :
      "This name isn’t in the collection. DinoWiki can check public sources and create a local, research-only page with citations."}</p>
    {state === "unavailable" && <p role="status">Some sources couldn’t be reached. Please try again.</p>}
    <div className={s.actions}>
      <button type="button" className="atlas-button atlas-button--primary" onClick={create}>
        {state === "unavailable" ? "Try again" : fromAnswer ? "Save research page" : "Research dinosaur"}
      </button>
      <button type="button" onClick={() => setState("dismissed")}>Not now</button>
    </div>
  </div>;
}

export function PublicAnswer({ query, subject, children, onNavigate }: {
  query: string; subject?: string; children: ReactNode; onNavigate: () => void;
}) {
  const [result, setResult] = useState<ResearchAnswer | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(async () => {
      if (controller.signal.aborted) return;
      try {
        const answer = await researchQuestion(query, subject, controller.signal);
        if (!controller.signal.aborted) setResult(answer);
      } catch {
        if (!controller.signal.aborted) setResult({ status: "unavailable" });
      }
    });
    return () => controller.abort();
  }, [query, subject]);

  if (result?.status !== "answered") return <div role="status">
    {children}
    {!result && <Busy>Looking beyond the atlas. Checking public sources and indexing relevant passages…</Busy>}
    {result?.status === "unavailable" && <p className={s.hint}>I couldn’t complete the public source search. Try again later.</p>}
    {result?.status === "no_match" && <p className={s.hint}>I checked public sources but couldn’t verify an answer. Other research may exist.</p>}
    {result?.status === "clarify" && <p className={s.hint}>Try one dinosaur name and a specific question.</p>}
  </div>;
  const row = result.evidence;
  const excerpt = ["Study", "Excerpt", "Overview"].includes(row.kind);
  return <div className={s.result} role="status">
    <div className={s.label}>{result.cached ? "Saved source" : "Public source"} · {row.subject}</div>
    <p>{excerpt ? <q>{row.body}</q> : <><strong>{row.kind}</strong> · {row.body}</>}</p>
    <Source row={row} />
    {result.page && <OpenPage href={"/research/" + result.page} name={row.subject} onNavigate={onNavigate} />}
    {result.can_create && <ResearchName name={row.subject} fromAnswer onNavigate={onNavigate} submitted={false} />}
  </div>;
}
