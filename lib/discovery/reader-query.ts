import rules from "../../services/ml/dinowiki_ml/reader_query_rules.json";
import glossary from "../../services/ml/dinowiki_ml/reader_glossary.json";
import { listTaxa } from "../content/repository";
import { normalizeSearchText, oneEditApart } from "../search/search";

const cleanup = rules.cleanup.map(([pattern, replacement]) => [new RegExp(pattern, "g"), replacement] as const);
const nameSlots = rules.name_slots.map(pattern => new RegExp(pattern));
const ageOperations = ["period", "overlap", "earlier", "later"] as const;
const glossaryPatterns = glossary.phrases.map(pattern => new RegExp(pattern));
export const glossaryEntries: Readonly<Record<string, { title: string; aliases: string[]; summary: string;
  sources: { label: string; href: string }[] }>> = glossary.entries;
const glossaryAliases = new Map(Object.entries(glossaryEntries).flatMap(([id, entry]) =>
  entry.aliases.map(alias => [alias, id] as const),
));

export const readerPlaceTail = new RegExp(rules.place_tail);
export const readerPronoun = new RegExp(rules.pronoun, "i");
export const readerWhereFeaturePrefix = new RegExp(rules.where_feature_prefix);

export function normalizeReaderQuery(question: string) {
  let text = normalizeSearchText(question);
  for (const [pattern, replacement] of cleanup) text = text.replace(pattern, replacement);
  return text.trim().replace(/\s+/g, " ");
}

const oldAge = new RegExp(rules.oldest);
const ageFraming = new RegExp(rules.age_framing, "g");
export function readerAgeOperation(rest: string, subjects: number) {
  if (!subjects && oldAge.test(rest)) return "oldest";
  if (subjects !== 2) return;
  if (new RegExp(rules.coexistence).test(rest)) return "overlap";
  const order = rest.match(new RegExp(rules.timeline));
  if (order) return order[1].startsWith("oldest") === (order[2] === "first") ? "earlier" : "later";
  const prompt = rest.replace(ageFraming, " ").trim().replace(/\s+/g, " ");
  return ageOperations.find(operation => new RegExp(rules[operation]).test(
    (operation === "earlier" || operation === "later") && rest.startsWith("which ")
      ? prompt.replace(/\bor\b/g, "").trim()
      : prompt,
  ));
}

export const readerNames = listTaxa({ includeArchived: true }).flatMap(taxon =>
  [taxon.scientificName, taxon.scientificName.split(" ")[0], taxon.commonName, ...taxon.aliases].filter(Boolean)
    .map(name => ({ slug: taxon.slug, phrase: normalizeSearchText(name!) })),
).sort((a, b) => b.phrase.length - a.phrase.length);

export function correctReaderSubject(text: string) {
  const token = nameSlots.map(pattern => text.match(pattern)?.[1]).find(Boolean);
  if (!token) return;
  const candidates = new Set(readerNames.filter(({ phrase }) => /^[a-z]{5,}$/.test(phrase) && oneEditApart(token, phrase))
    .map(({ slug }) => slug));
  return candidates.size === 1 ? { token, slug: [...candidates][0] } : undefined;
}

export function readerCatalogProjection(text: string) {
  const listed = text.match(new RegExp(rules.list_diet));
  if (listed) return { predicate: listed[1], projection: "diet", single: false } as const;
  const described = text.match(new RegExp(rules.descriptive_diet));
  if (described) return { predicate: "which dinosaurs " + described[1], projection: "diet", single: true } as const;
  return { predicate: text, projection: null, single: false } as const;
}

export function readerSizeExample(text: string) {
  const match = rules.size_examples.map(pattern => text.match(new RegExp(pattern))).find(Boolean);
  if (!match) return;
  return { dimension: match[1], group: match[2].replace(/ (?:dinosaurs?|dinos?|species)$/, ""), unit: match[3] };
}

export function readerReference(text: string, groups: Record<string, string[]>, places: Record<string, string>) {
  const start = text.match(new RegExp(rules.reference_start));
  if (start) {
    const boundary = start[2].match(/^(.*?) (?:from|found in) (.+)$/);
    const noun = boundary?.[1];
    if (noun && (["dinosaur", "dino"].includes(noun) || Object.hasOwn(groups, noun.replace(/ (?:dinosaur|dino)$/, "")))) {
      const place = Object.keys(places).sort((a, b) => b.length - a.length).find(phrase => boundary[2].startsWith(phrase + " "));
      if (place) return { predicate: "which " + noun + " from " + place, example: false };
    }
  }
  const groupStart = text.match(new RegExp(rules.group_example_start));
  if (!groupStart) return;
  for (const group of Object.keys(groups).sort((a, b) => b.length - a.length)) {
    for (const phrase of [group + " dinosaurs", group + " dinos"]) {
      if (groupStart[2].startsWith(phrase + " ")) return { predicate: "which " + phrase, example: true };
    }
  }
}

export function readerGlossary(text: string) {
  for (const pattern of glossaryPatterns) {
    const match = text.match(pattern);
    if (!match) continue;
    const terms = match.slice(1).map(term => glossaryAliases.get(term));
    if (terms.every(term => term !== undefined) && new Set(terms).size === terms.length) return terms;
  }
}
