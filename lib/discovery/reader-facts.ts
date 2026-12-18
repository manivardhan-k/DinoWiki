import { getDinoFacts, whenItLived, type FactSource } from "../content/dino-facts";
import { getTaxon, listTaxa } from "../content/repository";
import { groupVocabulary, placeVocabulary, resolvedPlaceLabels, siteLabels } from "../search/dino-answers";
import { normalizeSearchText } from "../search/search";

export const readerFactTopics = ["age", "diet", "group", "predator"] as const;
export type ReaderFactTopic = (typeof readerFactTopics)[number];

function factRow(slug: string, topic: ReaderFactTopic, value: string, sources: FactSource[]) {
  const identity = sources[0]?.href ?? "";
  return { id: [slug, topic, identity].join(":"), topic, value, sources };
}

export function readerFactRecord(slug: string) {
  const data = getDinoFacts(slug);
  if (!data) return;
  const temporalRange = getTaxon(slug)?.temporalRange;
  const facts = [
    factRow(slug, "age", whenItLived(data), data.ageSources),
    factRow(slug, "diet", data.dietAnswer, data.dietSources),
    factRow(slug, "group", "It was " + (/^[aeiou]/.test(data.kind) ? "an " : "a ") + data.kind + ".", data.groupSources),
    ...(data.predatorSource ? [factRow(slug, "predator", "The source identifies it as a predator.",
      [{ label: "Evidence for predation", href: data.predatorSource }])] : []),
  ].filter(fact => fact.sources.length);
  return {
    slug, name: data.name, period: data.period, group: data.group, kind: data.kind,
    otherCatalogEpoch: data.otherCatalogEpoch ?? null, disputedEpoch: data.disputedEpoch ?? false,
    ageNote: data.ageNote ?? null, age: data.age ?? null, diet: data.diet, dietBasis: data.dietBasis ?? null,
    interval: temporalRange ? [temporalRange.minMa, temporalRange.maxMa] as const : null,
    facts, sites: data.places.map(site => ({
      ...site, id: slug + ":site:" + new URL(site.sourceUrl).searchParams.get("id"), labels: siteLabels(site),
    })),
  };
}

export function readerFactsData() {
  const active = new Set(listTaxa().map(t => t.slug));
  const records = listTaxa({ includeArchived: true }).map(t => {
    const record = readerFactRecord(t.slug);
    if (!record) throw new Error("Missing factual record for " + t.slug);
    return { ...record, scientificName: t.scientificName, archived: !active.has(t.slug),
      aliases: [...new Set([t.scientificName, t.commonName ?? "", t.scientificName.split(" ")[0], ...t.aliases]
        .map(normalizeSearchText).filter(Boolean))] };
  });
  return {
    records: records.sort((a, b) => a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0),
    places: placeVocabulary, placeLabels: resolvedPlaceLabels,
    groups: groupVocabulary,
  };
}
