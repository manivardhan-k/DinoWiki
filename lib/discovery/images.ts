import { z } from "zod";
import frozen from "../../services/ml/sources/visual-corpus.json";
import { listTaxa } from "../content/repository";
import { serviceOrigin } from "./client";

const result = z.object({
  id: z.string(), parent_id: z.string(), view: z.string(), role: z.enum(["specimen_mount", "illustrative_life"]),
  sha256: z.string(), cosine: z.number().min(-1.00001).max(1.00001),
});
const reply = z.object({
  corpus_version: z.literal(frozen.corpus_version), query_truncated: z.boolean(), results: z.array(result).max(5),
});

export async function searchViews(query: string, imageId: string | null, signal: AbortSignal) {
  const origin = serviceOrigin();
  const options: RequestInit = { signal, credentials: "omit", redirect: "error" };
  const response = await fetch(origin + "/search/images/" + (imageId ? "similar" : "text"), {
    ...options, method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(imageId ? { image_id: imageId } : { query }),
  });
  if (!response.ok) throw new Error("The local image index is unavailable. Check the visual setup.");
  const body = reply.safeParse(await response.json());
  if (!body.success) throw new Error("The image results did not match this atlas.");
  const hits = body.data.results;
  if (new Set(hits.map((h) => h.id)).size !== hits.length) throw new Error("The image results contain duplicate views.");
  const views = await Promise.all(hits.map(async (hit) => {
    const parent = frozen.parents.find((p) => p.id === hit.parent_id && p.role === hit.role);
    const views: Record<string, { sha256: string } | undefined> = parent?.views ?? {};
    if (!parent || !views[hit.view] || views[hit.view]?.sha256 !== hit.sha256 ||
        hit.id !== parent.id + "--" + hit.view || hit.id === imageId) {
      throw new Error("The image result could not be verified.");
    }
    const png = await fetch(origin + "/images/" + encodeURIComponent(hit.id), options);
    if (!png.ok || png.headers.get("Content-Type") !== "image/png") throw new Error("The local view is unavailable.");
    const bytes = await png.arrayBuffer();
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), b => b.toString(16).padStart(2, "0")).join("");
    if (hash !== hit.sha256) throw new Error("The image did not match its recorded checksum.");
    const name = listTaxa().find((t) => t.slug === parent.taxon)?.scientificName ?? parent.taxon;
    return { id: hit.id, name, view: hit.view, role: hit.role, cosine: hit.cosine, source: parent.source_url,
      license: parent.license, attribution: parent.attribution, rights: parent.rights_note,
      blob: new Blob([bytes], { type: "image/png" }) };
  }));
  return { views, truncated: body.data.query_truncated };
}
