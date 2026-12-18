import { readFileSync } from "node:fs";
import { requestDiscovery } from "../../../lib/discovery/client";

const queries: { id: string; query: string }[] = JSON.parse(readFileSync(0, "utf8"));
const cards: Record<string, string[]> = {};
for (const { id, query } of queries) {
  const result = await requestDiscovery("search", query, AbortSignal.timeout(20_000));
  if (result.kind !== "search" || result.mode !== "hybrid") throw new Error(`Expected hybrid evidence search for ${id}`);
  cards[id] = result.evidence.map((item) => item.id);
}
process.stdout.write(JSON.stringify(cards));
