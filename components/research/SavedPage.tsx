"use client";

import Link from "next/link";
import { ArrowDown, ArrowLeft } from "lucide-react";
import { Fragment, useEffect, useState } from "react";
import { readResearch, type PublicPassage, type ResearchFinding, type ResearchPage,
  type ResearchSource, type ResearchTopic } from "../../lib/discovery/research";
import { Source } from "./PublicResearch";
import s from "./PublicResearch.module.css";

const topics: { key: ResearchTopic; title: string; fields: string[] }[] = [
  { key: "overview", title: "Overview", fields: ["Classification", "Group", "Pronunciation"] },
  { key: "measurements", title: "Key measurements", fields: ["Length", "Weight"] },
  { key: "setting", title: "Time and place", fields: ["Period", "First fossil interval", "Found in", "Habitat"] },
  { key: "fossils", title: "Fossil basis", fields: [] },
  { key: "anatomy", title: "Anatomy", fields: [] },
  { key: "behavior", title: "Diet and behavior", fields: ["Diet"] },
  { key: "discovery", title: "Discovery and naming", fields: ["Named by", "Name meaning"] },
  { key: "uncertainty", title: "Evidence limits", fields: [] },
];

function SourceNumbers({ rows, sources }: { rows: ResearchSource[]; sources: ResearchSource[] }) {
  const numbers = rows.map(row => sources.findIndex(item => item.url === row.url) + 1).sort((a, b) => a - b);
  return <sup className={s.numbers}>
    {numbers.map((number, i) => <Fragment key={number}>
      {i > 0 && <span aria-hidden>, </span>}
      <a href={"#record-" + number} aria-label={"Source " + number + ", " + sources[number - 1].source}>{number}</a>
    </Fragment>)}
  </sup>;
}

function Finding({ item, sources }: { item: ResearchFinding; sources: ResearchSource[] }) {
  return <>{item.excerpt ? <q>{item.body}</q> : item.body}&nbsp;<SourceNumbers rows={item.references} sources={sources} /></>;
}

function SavedRecord({ page }: { page: ResearchPage }) {
  const facts = new Map(page.facts.map(row => [row.kind, row]));
  const overview = facts.get("Overview");
  const intro = page.sections.overview?.[0] ?? (overview && { body: overview.body, excerpt: true, references: [overview] });
  const rows = topics.map(topic => ({
    ...topic,
    details: topic.fields.map(label => facts.get(label)).filter((row): row is PublicPassage => !!row),
    findings: topic.key === "overview" ? [] : page.sections[topic.key] ?? [],
    sites: topic.key === "setting" ? page.sites : [],
  })).filter(row => row.details.length || row.findings.length || row.sites.length);

  const sources: ResearchSource[] = [];
  for (const source of [...(intro?.references ?? []), ...rows.flatMap(row => [
    ...row.details, ...row.sites, ...row.findings.flatMap(finding => finding.references),
  ])]) {
    if (!sources.some(item => item.url === source.url)) sources.push(source);
  }
  const further = page.studies.filter(study => !sources.some(row => row.url === study.url));
  const summary = [facts.get("Period") ?? facts.get("First fossil interval"), facts.get("Diet"), facts.get("Found in")];
  return <>
    <header className="exhibit exhibit--text">
      <div className="exhibit-intro">
        <p className={s.savedDate}>Saved research · <time dateTime={page.created}>{page.created}</time></p>
        <h1 className={page.name.split(" ")[0].length > 14 ? "long-name" : undefined}>{page.name}</h1>
        <p className="exhibit-period">{summary.flatMap(row => row ? [row.body] : []).join(" · ")}</p>
        {intro && <p className="research-summary"><Finding item={intro} sources={sources} /></p>}
        <a className="atlas-text-link" href="#research-pane">Read the research record <ArrowDown size={17} aria-hidden /></a>
      </div>
    </header>

    <div className="research-panel research-rail" id="research-pane">
      <header className="research-panel__masthead"><p>Research record</p></header>
      <nav aria-label="Research record sections" className={"research-panel__nav " + s.contents}>
        {rows.map(row => <a key={row.key} href={"#" + row.key}>{row.title}</a>)}
        <a href="#references">References</a>
      </nav>
      <div className="research-panel__scroll">
        {rows.map(({ key, title, details, sites, findings }) => <section className="research-section" key={key} id={key}>
          <h2>{title}</h2>
          {details.length > 0 && <dl className="measurement-list">
            {details.map(item => <div key={item.kind}>
              <dt>{item.kind}</dt>
              <dd>{item.body}&nbsp;<SourceNumbers rows={[item]} sources={sources} /></dd>
            </div>)}
          </dl>}
          {sites.length > 0 && <div className={s.localities}>
            <h3>Recorded fossil sites</h3>
            <ul>{sites.map(item => <li key={item.url}>{item.body}&nbsp;<SourceNumbers rows={[item]} sources={sources} /></li>)}</ul>
          </div>}
          {findings.length > 0 && <div className={s.findings}>
            {findings.map(item => <p key={item.body}><Finding item={item} sources={sources} /></p>)}
          </div>}
        </section>)}
        <section className="research-section" id="references">
          <h2>References</h2>
          <p>Assembled from public sources and saved locally. This record hasn’t been reviewed for the atlas.</p>
          <ol className={s.references}>{sources.map((row, index) =>
            <li key={row.url} id={"record-" + (index + 1)}><Source row={row} /></li>)}</ol>
          {further.length > 0 && <>
            <h3 className={s.further}>Further reading</h3>
            {further.map(row => <Source row={row} key={row.url} />)}
          </>}
        </section>
      </div>
    </div>
  </>;
}

export function SavedPage({ slug }: { slug: string }) {
  const [page, setPage] = useState<ResearchPage>();
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    readResearch(slug, controller.signal).then(record => {
      if (!controller.signal.aborted) setPage(record);
    }).catch(cause => {
      if (!controller.signal.aborted) setError(cause?.message === "missing"
        ? "This research page isn’t saved on this device." : "The local research service is unavailable. Try reloading the page.");
    });
    return () => controller.abort();
  }, [slug]);

  return <article className={s.page}>
    <Link href="/" className="atlas-text-link"><ArrowLeft size={17} aria-hidden /> Collection</Link>
    {page ? <SavedRecord page={page} /> : <p role="status">{error || "Opening saved research…"}</p>}
  </article>;
}
