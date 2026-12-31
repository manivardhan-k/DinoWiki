/** Exercise the production discovery API and the atlas client parsers against every local record. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import descriptions from "../../services/ml/sources/pbdb-descriptions.json";
import papers from "../../services/ml/sources/paper-passages.json";
import images from "../../services/ml/sources/visual-corpus.json";
import { parseDiscovery, parsePaperSearch, serviceOrigin, type Evidence } from "../../lib/discovery/client";
import { searchViews } from "../../lib/discovery/images";

const origin = serviceOrigin();
const artifacts = new URL("../../services/ml/.artifacts/", import.meta.url);
type Probe = Pick<Evidence, "id" | "record_type" | "taxon_slug" | "text"> & { reference_id?: string };

async function textProbes(): Promise<Probe[]> {
  const catalog: { records: Probe[] } = JSON.parse(await readFile(new URL("catalog.json", artifacts), "utf8"));
  const excerpts: { version: string; text: Record<string, string> } = JSON.parse(
    await readFile(new URL(`literature/${papers.version}.json`, artifacts), "utf8"),
  );
  assert.equal(excerpts.version, papers.version, "Local paper excerpts have a different version");
  return [
    ...catalog.records,
    ...descriptions.records.map((r): Probe => ({
      id: `description:${r.taxon_slug}:${r.provenance.source_id}`, record_type: "description",
      taxon_slug: r.taxon_slug, text: r.text,
    })),
    ...papers.passages.map((r): Probe => ({
      id: r.id, record_type: "passage", taxon_slug: r.taxon_slug, reference_id: r.reference_id, text: excerpts.text[r.id],
    })),
  ];
}

async function verifyText() {
  const probes = await textProbes();
  const expected = new Set(probes.map((p) => p.id));
  const seen = new Set<string>();
  const counts: Record<string, number> = {};
  assert.equal(expected.size, probes.length, "Duplicate source IDs in the release corpus");
  for (const p of probes) {
    if (seen.has(p.id)) continue;
    assert(p.text, `Missing local text for ${p.id}`);
    const response = await fetch(origin + "/search/text", {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(20_000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: Array.from(p.text).slice(0, 400).join(""), mode: "semantic", top_k: 20,
        include_supplementary: p.record_type === "description",
        filters: { taxon_slug: p.taxon_slug, record_types: [p.record_type], reference_id: p.reference_id } }),
    });
    assert(response.ok, `Search for ${p.id} returned HTTP ${response.status}`);
    const body = await response.json();
    const parsed = p.record_type === "passage" ? await parsePaperSearch(body) : parseDiscovery("search", body);
    assert(parsed.kind === "search" && parsed.mode === "semantic", "Expected a semantic search response");
    for (const row of parsed.evidence) {
      assert(expected.has(row.id) && row.taxon_slug === p.taxon_slug && row.record_type === p.record_type,
        `Unexpected record for ${p.id}: ${row.id}`);
      if (p.reference_id) assert(row.references.some((ref) => ref.id === p.reference_id));
      if (!seen.has(row.id)) counts[row.record_type] = (counts[row.record_type] ?? 0) + 1;
      seen.add(row.id);
    }
    assert(seen.has(p.id), `Search for the source text did not return ${p.id}`);
  }
  assert.deepEqual(seen, expected);
  return counts;
}

async function verifyImages() {
  let publicViews = 0;
  let draftViews = 0;
  for (const parent of images.parents) {
    for (const [view, entry] of Object.entries<{ sha256: string }>(parent.views)) {
      const id = `${parent.id}--${view}`;
      const url = origin + "/images/" + encodeURIComponent(id);
      const options = { redirect: "error" as const, signal: AbortSignal.timeout(20_000) };
      let response = await fetch(url, options);
      if (parent.role === "draft_candidate") {
        draftViews++;
        assert.equal(response.status, 404, `Draft visible by default: ${id}`);
        await response.body?.cancel();
        response = await fetch(url + "?include_drafts=true", options);
      } else {
        publicViews++;
        const { views } = await searchViews("", id, options.signal);
        assert(views.length > 0, `Missing similar views for ${id}`);
      }
      assert(response.ok, `Image fetch failed for ${id}`);
      assert.equal(response.headers.get("Content-Type"), "image/png");
      assert.equal(createHash("sha256").update(new Uint8Array(await response.arrayBuffer())).digest("hex"), entry.sha256, id);
    }
  }
  return { publicViews, draftViews };
}

console.log(JSON.stringify({ text: await verifyText(), images: await verifyImages() }, null, 2));
