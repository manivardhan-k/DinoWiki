import { readFileSync } from "node:fs";
import { searchTaxa } from "../../../lib/search/search.ts";

const taxa = JSON.parse(readFileSync(new URL("../../../data/taxa/index.json", import.meta.url), "utf8"));
const queries = JSON.parse(readFileSync(0, "utf8"));
const result = queries.map((query) => searchTaxa(query, taxa, 10).map((taxon) => taxon.slug));
process.stdout.write(JSON.stringify(result));
