import { z } from "zod";
import { serviceOrigin } from "./client";

const slug = z.string().regex(/^[a-z]+(?:-[a-z]+)*$/).max(90);
const name = z.string().regex(/^[A-Z][a-z]{1,37}(?: [a-z]{2,38})?$/);
const date = z.string().regex(/^\d{4}-\d\d-\d\d$/);
const record = z.object({ name, slug, created: date });
const sourceUrl = z.string().regex(/^https:\/\/(?:www\.nhm\.ac\.uk\/discover\/dino-directory\/[a-z]+\.html|paleobiodb\.org\/(?:classic\/basicTaxonInfo\?taxon_no=\d+|data1\.2\/occs\/single\.json\?id=\d+&vocab=pbdb&show=loc,strat,ref,coll)|en\.wikipedia\.org\/w\/index\.php\?oldid=\d+|pmc\.ncbi\.nlm\.nih\.gov\/articles\/PMC\d+\/)$/);
const passage = z.object({
  subject: name, accessed: date, kind: z.string().min(1).max(40),
  body: z.string().min(1).max(640), source: z.string().min(1).max(320),
  url: sourceUrl, credit: z.string().min(1).max(320),
});
// Additional publications are explicitly linked in the local editorial notes.
const citation = passage.pick({ source: true, credit: true, accessed: true }).extend({
  url: z.union([sourceUrl, z.enum([
    "https://doi.org/10.26879/1242",
    "https://doi.org/10.1016/j.cretres.2018.11.021",
    "https://www.smithsonianmag.com/science-nature/i-is-for-irritator-156521685/",
  ])]),
});
const topic = z.enum(["overview", "measurements", "setting", "fossils", "anatomy", "behavior", "discovery", "uncertainty"]);
const finding = z.object({
  body: z.string().min(1).max(650), excerpt: z.boolean(), references: z.array(citation).min(1).max(4),
});
const profile = record.extend({
  facts: z.array(passage).min(2).max(24), studies: z.array(passage).max(3),
  sites: z.array(passage).max(3).default([]),
  sections: z.partialRecord(topic, z.array(finding).min(1).max(4)).default({}),
});
const created = z.union([
  z.object({ status: z.enum(["saved", "atlas"]), slug }),
  z.object({ status: z.enum(["no_match", "unavailable"]) }),
]);
const answer = z.union([
  z.object({ status: z.literal("answered"), cached: z.boolean(), evidence: passage,
    can_create: z.boolean(), page: slug.nullable() }),
  z.object({ status: z.enum(["no_match", "unavailable", "clarify"]) }),
]);

export type PublicPassage = z.infer<typeof passage>;
export type ResearchSource = z.infer<typeof citation>;
export type ResearchFinding = z.infer<typeof finding>;
export type ResearchTopic = z.infer<typeof topic>;
export type ResearchRecord = z.infer<typeof record>;
export type ResearchPage = z.infer<typeof profile>;
export type ResearchAnswer = z.infer<typeof answer>;

async function request(path: string, data?: object, signal?: AbortSignal) {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal?.aborted) cancel();
  signal?.addEventListener("abort", cancel);
  const timer = window.setTimeout(cancel, 25_000);
  try {
    const response = await fetch(serviceOrigin() + "/research/" + path, {
      method: data ? "POST" : "GET", signal: controller.signal, credentials: "omit",
      cache: "no-store", redirect: "error",
      ...(data && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) }),
    });
    if (!response.ok) throw new Error(response.status === 404 ? "missing" : "unavailable");
    return await response.json();
  } finally {
    window.clearTimeout(timer);
    signal?.removeEventListener("abort", cancel);
  }
}

export async function researchQuestion(query: string, subject: string | undefined, signal: AbortSignal) {
  return answer.parse(await request("ask", { query, subject }, signal));
}

export async function researchName(name: string) {
  return created.parse(await request("pages", { name, confirmed: true }));
}

export async function savedResearch(signal: AbortSignal) {
  return z.array(record).parse(await request("pages", undefined, signal));
}

export async function readResearch(id: string, signal: AbortSignal) {
  const page = profile.parse(await request("pages/" + slug.parse(id), undefined, signal));
  if (page.slug !== id || [...page.facts, ...page.studies, ...page.sites].some(row => row.subject !== page.name)) {
    throw new Error("mismatch");
  }
  return page;
}

export function candidateName(query: string) {
  const text = query.trim().replace(/\s+/g, " ");
  if (!/^[a-z]{2,38}( [a-z]{2,38})?$/i.test(text) ||
    /\b(what|that|who|why|how|when|where|which|do|did|does|is|are|was|were|can|could|tell|show|find|about|the|with|and|or|not|any|dinosaurs?|fossils?|eggs?|name|diet|length|size|speed|teeth|weight|height|skin|bones?|habitat|period|facts?|meaning|predator|prey|wings?|feathers?)\b/i.test(text)) return "";
  return text[0].toUpperCase() + text.slice(1).toLowerCase();
}
