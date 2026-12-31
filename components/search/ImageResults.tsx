"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import type { searchViews } from "../../lib/discovery/images";

type View = Awaited<ReturnType<typeof searchViews>>["views"][number] & { url: string };
type State = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; views: View[]; truncated: boolean };

function ViewList({ query, imageId, select }: { query: string; imageId: string | null; select: (id: string | null) => void }) {
  const [state, setState] = useState<State>({ status: "loading" });
  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(30000)]);
    const urls: string[] = [];
    async function load() {
      try {
        const { searchViews } = await import("../../lib/discovery/images");
        const data = await searchViews(query, imageId, signal);
        if (controller.signal.aborted) return;
        const views = data.views.map(view => {
          const url = URL.createObjectURL(view.blob);
          urls.push(url);
          return { ...view, url };
        });
        setState({ status: "ready", views, truncated: data.truncated });
      } catch (error) {
        if (!controller.signal.aborted) setState({ status: "error", message: error instanceof TypeError ?
          "The local image service is unavailable." : error instanceof Error ? error.message : "Image search failed." });
      }
    }
    void load();
    return () => { controller.abort(); urls.forEach(url => URL.revokeObjectURL(url)); };
  }, [query, imageId]);
  return (
    <section className="discovery-response" aria-label="Rendered views">
      <h3>{imageId ? "Similar views" : "Rendered views"}</h3>
      <p>Shape-only views of three models. Similarity scores cannot establish species, skin texture or original color.</p>
      {imageId && <button className="text-button" onClick={() => select(null)} type="button">Back to text results</button>}
      {state.status === "loading" && <p role="status">Finding and verifying views…</p>}
      {state.status === "error" && <p role="alert">{state.message}</p>}
      {state.status === "ready" && <>
        {state.truncated && <p role="status">The visual encoder shortened this query to fit its 77-token limit.</p>}
        {!state.views.length && <p>No eligible views were returned.</p>}
        <ul className="discovery-list">{state.views.map(view => (
          <li key={view.id} className="discovery-record discovery-view">
            <Image src={view.url} unoptimized width={128} height={128} alt={view.name + ", " + view.view + " neutral render"} />
            <div>
              <h4><em>{view.name}</em></h4>
              <p>{view.role === "specimen_mount" ? "Specimen mount" : "Illustrative life model"} · {view.view} · cosine {view.cosine.toFixed(3)}</p>
              <p className="discovery-meta">{view.source ? <a href={view.source} target="_blank" rel="noreferrer">{view.attribution}</a> : view.attribution} · {view.license}</p>
              <p className="discovery-meta">{view.rights}</p>
              <button className="text-button" onClick={() => select(view.id)} type="button">Find similar views</button>
            </div>
          </li>
        ))}</ul>
      </>}
    </section>
  );
}

export function ImageResults({ query }: { query: string }) {
  const [imageId, select] = useState<string | null>(null);
  return <ViewList key={imageId ?? query} query={query} imageId={imageId} select={select} />;
}
