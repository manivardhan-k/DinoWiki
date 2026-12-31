import rules from "../../services/ml/dinowiki_ml/reader_query_rules.json";
import { getDinoFacts, whenItLived, type DinoFacts, type FactSource, type FossilPlace } from "../content/dino-facts";
import { getTaxon, listTaxa } from "../content/repository";
import { correctReaderSubject, glossaryEntries, normalizeReaderQuery, readerAgeOperation, readerCatalogProjection,
  readerGlossary, readerPlaceTail } from "../discovery/reader-query";
import type { SearchTaxon } from "../content/schemas";
import { normalizeSearchText, oneEditApart } from "./search";

export type DinoMatch = DinoFacts & { feedingEvidence?: FactSource };

export type DinoAnswer =
  | { kind: "name" | "unsupported" }
  | { kind: "list" | "species" | "definition" | "empty" | "unresolved"; heading: string; summary: string;
      sources?: FactSource[]; items: DinoMatch[]; groupBy?: "continent"; includeDiet?: boolean };

export type CatalogAnswer = Extract<DinoAnswer, { items: DinoMatch[] }>;

const theropods = ["theropod", "tyrannosaur", "ostrichLike", "therizinosaur", "spinosaur", "raptor", "beaked", "earlyBird"];
const types: [RegExp, string[], boolean?][] = [
  [/\b(?:long necked|long necks?|longnecks?)\b/g, ["sauropod", "sauropodomorph"], true],
  [/\bsauropods?\b/g, ["sauropod"]], [/\btheropods?\b/g, theropods],
  [/\b(?:raptors?|dromaeosaurs?)\b/g, ["raptor"]],
  [/\bhorned\b/g, ["horned"], true], [/\bceratopsians?\b/g, ["ceratopsian", "horned"]],
  [/\b(?:armou?red|with armou?r)\b/g, ["ankylosaur", "stegosaur", "nodosaur"], true],
  [/\bankylosaurs?\b/g, ["ankylosaur", "nodosaur"]],
  [/\b(?:duck billed|duckbills?)\b/g, ["duckbill"], true], [/\bhadrosaurs?\b/g, ["duckbill"]],
  [/\b(?:dome headed|domeheads?)\b/g, ["domeHead"], true], [/\bstegosaurs?\b/g, ["stegosaur"]],
  [/\bnodosaurs?\b/g, ["nodosaur"]], [/\btyrannosaurs?\b/g, ["tyrannosaur"]], [/\bspinosaurs?\b/g, ["spinosaur"]],
  [/\bostrich like\b/g, ["ostrichLike"], true], [/\b(?:early birds?|birds?)\b/g, ["earlyBird"]],
];
// Serialize allowed aliases as data. Both readers use these same group sets.
const groupWords = [
  "long necked", "long neck", "long necks", "longneck", "longnecks", "sauropod", "sauropods", "theropod", "theropods",
  "raptor", "raptors", "dromaeosaur", "dromaeosaurs", "horned", "ceratopsian", "ceratopsians", "armored", "armoured",
  "ankylosaur", "ankylosaurs", "duck billed", "duckbill", "duckbills", "hadrosaur", "hadrosaurs", "dome headed",
  "domehead", "domeheads", "stegosaur", "stegosaurs", "nodosaur", "nodosaurs", "tyrannosaur", "tyrannosaurs",
  "spinosaur", "spinosaurs", "ostrich like", "early bird", "early birds", "bird", "birds",
];
export const groupVocabulary = Object.fromEntries(groupWords.map(word => [
  word, types.find(([pattern]) => new RegExp(pattern.source).test(word))![1],
]));
const diets: [RegExp, string][] = [
  [/\b(?:predators?|predatory)\b/g, "predator"],
  [/\b(?:plant (?:eaters?|eating)|herbivor(?:es?|ous)|(?:ate|eats?|fed on|feed on) plants)\b/g, "plant eater"],
  [/\b(?:meat (?:eaters?|eating)|carnivor(?:es?|ous)|(?:ate|eats?|fed on|feed on) meat)\b/g, "meat eater"],
  [/\b(?:omnivor(?:es?|ous)|mixed diets?|(?:ate|eat) (?:both )?(?:plants and (?:animals|meat)|(?:animals|meat) and plants))\b/g, "mixed diet"],
];
const aliases: Record<string, string[]> = {
  Africa: ["African"], Asia: ["Asian"], Europe: ["European"], "North America": ["North American"],
  "South America": ["South American"], Americas: ["America", "The Americas"],
  Australia: ["Australian"], Antarctica: ["Antarctic"], Oceania: [],
  Egypt: ["Egyptian"], Morocco: ["Moroccan"], Tanzania: ["Tanzanian"], Niger: ["Nigerien"],
  "South Africa": ["South African"], "North Africa": ["North African", "Northern Africa"],
  "West Africa": ["West African", "Western Africa"], "East Africa": ["East African", "Eastern Africa"],
  Algeria: ["Algerian"], Nigeria: ["Nigerian"], Mexico: ["Mexican"],
  Mongolia: ["Mongolian"], China: ["Chinese"], Argentina: ["Argentine", "Argentinian"],
  "United States": ["US", "USA", "U.S.", "U.S.A.", "United States of America"], "United Kingdom": ["UK", "U.K.", "Britain", "Great Britain", "British"],
  Canada: ["Canadian"], Germany: ["German"], France: ["French"], Belgium: ["Belgian"], Spain: ["Spanish"], Switzerland: ["Swiss"],
};

const geography = new Map<string, string>();
const placeLabels = new Map<string, string>();
function addPlace(term: string, target: string) {
  const key = normalizeSearchText(term);
  const canonical = normalizeSearchText(target);
  if (!key) return;
  geography.set(key, canonical);
  if (!placeLabels.has(canonical)) placeLabels.set(canonical, target.trim());
}
// Recognize present-day country names even when the atlas has no selected sites there.
const countryNames = new Intl.DisplayNames(["en"], { type: "region" });
const countryCodes = [
  "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR",
  "BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ",
  "EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW",
  "GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY",
  "KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV",
  "MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY",
  "QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG",
  "TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM",
  "ZW",
].join(" ").split(" ");
for (const code of countryCodes) {
  const name = countryNames.of(code);
  if (name) addPlace(name, name);
}
for (const [name, variants] of Object.entries(aliases)) {
  for (const term of [name, ...variants]) addPlace(term, name);
}
for (const taxon of listTaxa()) {
  for (const site of getDinoFacts(taxon.slug)?.places ?? []) {
    for (const label of [site.country, site.continent, ...site.place.split(",")]) addPlace(label, label);
  }
}
const placeTerms = [...geography].sort(([a], [b]) => b.length - a.length);

function hasPhrase(text: string, phrase: string) {
  return (` ${text} `).includes(` ${phrase} `);
}
function removePhrase(text: string, phrase: string) {
  return (` ${text} `).replaceAll(` ${phrase} `, " ").trim();
}
export const siteRegions: Record<string, string[]> = {
  "north africa": ["egypt", "morocco"], "west africa": ["niger"], "east africa": ["tanzania"],
  americas: ["north america", "south america"],
};
export const placeVocabulary = Object.fromEntries(placeTerms);
export const resolvedPlaceLabels = Object.fromEntries(placeLabels);

export function siteLabels(site: FossilPlace) {
  const labels = [site.country, site.continent, ...site.place.split(",")].map(normalizeSearchText);
  return [...new Set([...labels, ...Object.keys(siteRegions).filter(region => siteRegions[region].some(label => labels.includes(label)))])];
}
function matchesPlace(site: FossilPlace, label: string) {
  return siteLabels(site).includes(label);
}

export function correctPlace(name: string) {
  if (geography.has(name)) return geography.get(name);
  if (!/^[a-z][a-z ]{4,}$/.test(name)) return;
  const corrections = new Set(placeTerms
    .filter(([phrase]) => phrase.length >= 5 && oneEditApart(name, phrase))
    .map(([, canonical]) => canonical));
  return corrections.size === 1 ? [...corrections][0] : undefined;
}
function findSubject(text: string, taxa: SearchTaxon[], includeArchived = false) {
  let match: { slug: string; name: string; rest: string } | undefined;
  const candidates = includeArchived ? [...taxa, ...listTaxa({ includeArchived: true }).filter(taxon => !liveSlugs.has(taxon.slug))] : taxa;
  for (const taxon of candidates) {
    const names = [taxon.scientificName, taxon.commonName, ...taxon.aliases]
      .filter((name): name is string => Boolean(name)).map(normalizeSearchText).sort((a, b) => b.length - a.length);
    const name = names.find(name => hasPhrase(text, name));
    if (name && (!match || name.length > match.name.length)) match = { slug: taxon.slug, name, rest: removePhrase(text, name) };
  }
  return match;
}
const liveSlugs = new Set(listTaxa().map(taxon => taxon.slug));

function asksForFossilLocations(question: string) {
  if (/^(?:fossil (?:sites|locations)|location)$/.test(question)) return true;
  if (/^where (?:can i (?:find|look up) (?:the )?fossils? for|(?:is|are|were|was) (?:the )?fossils? of)$/.test(question)) return true;
  const head = /^(?:where(?:abouts)?|(?:what|which) (?:country|countries|continents?|places?|sites?|locations?|regions?))\b/.exec(question);
  if (!head) return false;
  const description = question.slice(head[0].length).trim();
  const locationWords = /\b(?:originally|exactly|did|does|do|was|were|is|are|have|has|had|been|it|its|they|the|people|we|researchers|scientists|paleontologists|palaeontologists|fossils?|remains?|of|in|come|came|from|live|lived|find|found|discover|discovered|yield|yielded|recover|recovered)\b/g;
  return /\b(?:find|found|discover|discovered|yield|yielded|recover|recovered|live|lived|from)\b/.test(description)
    && !description.replace(locationWords, "").trim();
}

function asksForDiet(question: string) {
  // Normalize habitual phrasing only inside a complete diet question. Life
  // stages, specific foods, and exclusions still need their own evidence.
  const prompt = question.replace(/\b(?:usually|normally|typically|generally|the dinosaur called)\b/g, " ").replace(/\s+/g, " ").trim();
  if (/^(?:what (?:was|is) (?:its |s |the )?(?:usual |typical |normal )?diet(?: of)?|(?:s )?diet)$/.test(prompt)) return true;
  const action = prompt.replace(/^what (?:(?:(?:kinds?|types?|sorts?) of )?foods? )?/, "");
  return action !== prompt &&
    /^(?:(?:did|do|does|would) (?:it |they |a |an |the )?(?:(?:like to )?eat|feed on)|(?:was|were|is|are) (?:it |they |a |an |the )?(?:eating|feeding on))$/.test(action);
}

function speciesAnswer(fact: DinoFacts, rest: string): DinoAnswer | undefined {
  let summary: string;
  let sources: FactSource[] | undefined;
  if (new RegExp(rules.profile_summary).test(rest)) {
    const record = getTaxon(fact.slug);
    if (!record) return;
    summary = record.summary;
    sources = [{ label: "Species description", href: "/taxa/" + fact.slug + "#species-summary" }];
  } else if (asksForFossilLocations(rest)) {
    summary = "Fossils have been found at the sites below.";
  } else if (/^(?:when (?:did|does) (?:it )?live|how (?:long|many years) ago (?:did|was) (?:it )?(?:live|alive)|when (?:was|were) (?:it )?(?:alive|around)|(?:what|which) (?:time |time period|period|era)(?: did (?:it )?live(?: in| during)?| was (?:it )?from)?|period)$/.test(rest)) {
    summary = whenItLived(fact);
    sources = fact.ageSources;
  } else if (asksForDiet(rest)) {
    summary = fact.dietAnswer;
    sources = fact.dietSources;
  } else if (/^(?:(?:what|which) (?:type|kind|group)(?: of (?:dino|dinosaur))? (?:(?:was|is)(?: it)?|(?:did|does) (?:it )?belong to)|how (?:was|is) (?:it )?classified|(?:type|kind|group))$/.test(rest)) {
    sources = fact.groupSources;
    summary = `It was ${/^[aeiou]/.test(fact.kind) ? "an" : "a"} ${fact.kind}.`;
  } else if (new RegExp(rules.overview).test(rest)) {
    const record = getTaxon(fact.slug);
    summary = [record?.summary, whenItLived(fact), fact.dietAnswer].filter(Boolean).join(" ");
    sources = [...fact.ageSources, ...fact.dietSources];
    if (record) sources.unshift({ label: "Species description", href: "/taxa/" + fact.slug + "#species-summary" });
  } else {
    return undefined;
  }
  return { kind: "species", heading: fact.name, summary, sources, items: [fact] };
}

function compareAges(first: DinoFacts, rest: string, taxa: SearchTaxon[]): DinoAnswer | undefined {
  const subject = findSubject(rest, taxa, true);
  const second = subject && getDinoFacts(subject.slug);
  if (!subject || !second || second.slug === first.slug || first.disputedEpoch || second.disputedEpoch) return;
  const operation = readerAgeOperation(subject.rest, 2);
  if (!operation) return;

  const firstRange = getTaxon(first.slug)?.temporalRange;
  const secondRange = getTaxon(second.slug)?.temporalRange;
  if (!firstRange || !secondRange) return;
  const a = { ...firstRange, fact: first };
  const b = { ...secondRange, fact: second };
  const ranges = [a, b];
  const older = a.minMa > b.maxMa ? a : b.minMa > a.maxMa ? b : undefined;
  const dates = ranges.map(range => `${range.fact.name} is dated to ${range.maxMa}–${range.minMa} million years ago`).join(". ");
  let relation: string;
  if (operation === "period") {
    const period = first.period.split(" ").at(-1);
    relation = period === second.period.split(" ").at(-1)
      ? `Both are listed in the ${period}.` : "The fossils date to different geological periods.";
  } else if (operation === "overlap") {
    relation = older ? "Their recorded age ranges do not overlap." : "Their estimated age ranges overlap. That only establishes a possible overlap in time.";
  } else if (older) {
    const later = operation === "later";
    const choice = later ? (older === a ? b : a) : older;
    relation = `${choice.fact.name} has the ${later ? "later" : "earlier"} dated fossil interval.`;
  } else {
    relation = "The estimated intervals overlap, so the records do not establish which appeared first.";
  }
  return { kind: "list", heading: `${first.name} and ${second.name}`, summary: `${relation} ${dates}.`,
    sources: ranges.map(range => ({ label: `${range.fact.name} fossil age`, href: `/taxa/${range.fact.slug}#time-place` })),
    items: [first, second] };
}

// Only complete, supported questions reach the fact filters. Unrecognized modifiers
// (for example "largest", "without", or "ate fish") must never broaden a result.
export function normalizeDinoQuestion(query: string): string {
  return normalizeReaderQuery(query).replace(/\bever (found|discovered)\b/g, "$1");
}

function asksAboutObservedSites(query: string) {
  return /\b(?:fossils?|found|discovered|(?:this|the) atlas|dinowiki)\b/.test(normalizeSearchText(query));
}

export function siteRange(text: string) {
  const request = text.match(new RegExp(rules.outside_sites));
  if (!request) return;
  const excluded = geography.get(request[1]);
  const included = geography.get(request[2]);
  return included && excluded && included !== excluded ? { included, excluded } : null;
}

export function catalogConstraints(text: string, allowGroupDescriptions = true, allowSiteExclusions = false) {
  const area = allowSiteExclusions && siteRange(text);
  if (area) text = "in " + area.included;
  let rest = text;
  const locations = new Set<string>();
  const excludedLocations = new Set<string>(area ? [area.excluded] : []);
  let locationPattern = text;
  for (const [term, label] of placeTerms) {
    const excluded = allowSiteExclusions && [`outside of ${term}`, `outside ${term}`].find(phrase => hasPhrase(rest, phrase));
    if (excluded) {
      rest = removePhrase(rest, excluded);
      locationPattern = removePhrase(locationPattern, excluded);
      excludedLocations.add(label);
    }
    if (hasPhrase(rest, term)) {
      rest = removePhrase(rest, term);
      locationPattern = ` ${locationPattern} `.replaceAll(` ${term} `, " + ").trim();
      locations.add(label);
    }
  }
  const period = rest.match(/\b(?:(early|middle|late) )?(triassic|jurassic|cretaceous)\b/);
  if (period) rest = rest.replace(period[0], " ");
  let diet = "";
  let asksAboutFood = false;
  // Try the longer mixed-food phrase before its plant-only prefix.
  for (const [pattern, value] of [...diets].reverse()) {
    const remaining = rest.replace(pattern, " ");
    if (rest !== remaining) {
      diet = value;
      asksAboutFood = /\b(?:ate|eats?|fed on|feed on)\b/.test(rest);
      rest = remaining;
      break;
    }
  }
  let allowedGroups: string[] | undefined;
  for (const [pattern, groups, describesShape] of types) {
    // Everyday shape descriptions can be part of an anatomical requirement.
    if (!allowGroupDescriptions && describesShape) continue;
    const remaining = rest.replace(pattern, " ");
    if (rest !== remaining) {
      allowedGroups = groups;
      rest = remaining;
      break;
    }
  }
  return { rest, locations, excludedLocations, locationPattern, period, diet, asksAboutFood, allowedGroups };
}

function matchingFacts(taxa: SearchTaxon[], subject: DinoFacts | undefined, constraints: ReturnType<typeof catalogConstraints>,
                       anyPlace: boolean, includeDiet = false) {
  const { locations, excludedLocations, period, diet, asksAboutFood, allowedGroups } = constraints;
  const targets = [...locations];
  const candidates = subject ? [subject] : taxa.flatMap(taxon => getDinoFacts(taxon.slug) ?? []);
  const items: DinoMatch[] = [];
  for (const fact of candidates) {
    if (period && !hasPhrase(normalizeSearchText(fact.period), period[0])) continue;
    const eatsBoth = asksAboutFood && fact.diet.includes("mixed diet");
    const predator = diet === "predator";
    if (predator && !fact.predatorSource) continue;
    if (diet && !predator && !fact.diet.includes(diet) && !eatsBoth) continue;
    if (allowedGroups && !allowedGroups.includes(fact.group)) continue;
    const eligibleSites = fact.places.filter(site => ![...excludedLocations].some(label => matchesPlace(site, label)));
    if (!anyPlace && targets.some(label => !eligibleSites.some(site => matchesPlace(site, label)))) continue;
    const sharedSites = anyPlace ? [] : eligibleSites.filter(site => targets.every(label => matchesPlace(site, label)));
    const places = sharedSites.length ? sharedSites : eligibleSites.filter(site => targets.some(label => matchesPlace(site, label)));
    if (!places.length) continue;
    const href = predator ? fact.predatorSource : fact.dietSources[0]?.href;
    const feedingEvidence = (diet || includeDiet) && href ? { label: predator ? "predator" : fact.diet, href } : undefined;
    items.push({ ...fact, places, feedingEvidence });
  }
  return items.sort((a, b) => a.name.localeCompare(b.name));
}

function checkFossilExclusion(fact: DinoFacts, question: string): DinoAnswer | undefined {
  const request = /^(?:was|were|has|have|did) (?:(?:its|the) )?(?:fossils? (?:have )?(?:been )?)?(?:found|discovered) in (.+?) but (?:never|not) (?:found in |in )?(.+)$/.exec(question);
  if (!request) return;
  const included = geography.get(request[1]);
  const excluded = geography.get(request[2]);
  if (!included || !excluded) return;
  const matches = fact.places.filter(site => matchesPlace(site, included));
  const counterexamples = fact.places.filter(site => matchesPlace(site, excluded));
  if (!matches.length && !counterexamples.length) return;
  const summary = counterexamples.length
    ? "The atlas records a fossil find at the location the question rules out."
    : "The atlas has finds at the first place listed below. These records leave the proposed exclusion uncertain.";
  return { kind: "species", heading: fact.name, summary,
    items: [{ ...fact, places: [...new Set([...matches, ...counterexamples])] }] };
}

function hasNamedSite(sites: FossilPlace[], labels: string[], kind: string) {
  const matching = sites.filter(site => labels.every(label => matchesPlace(site, label)));
  return matching.length === 1 && (!/^(mine|quarry)$/.test(kind) ||
    hasPhrase(normalizeSearchText(matching[0].place), kind));
}

// Recompute the contextual constraint from the original words and local
// record before accepting a site or an age with alternatives.
export function contextualFact(text: string, slug: string) {
  const record = getDinoFacts(slug);
  if (!record) return;
  const group = text.match(new RegExp(rules.group_diet));
  if (group && Object.hasOwn(groupVocabulary, group[1])) {
    return groupVocabulary[group[1]].includes(record.group) ? { fact: "diet", locations: [] } : null;
  }
  if (/^(which|what) /.test(text)) {
    const { locationPattern, locations } = catalogConstraints(text);
    if (new RegExp(rules.site_request).test(locationPattern) && locations.size <= 1) {
      return { fact: "place", locations: [...locations] };
    }
  }
  const followup = text.match(rules.site_name_followup);
  if (followup || (text.startsWith("where ") && text.includes(" turn up"))) {
    const { locationPattern, locations } = catalogConstraints(followup?.[1] ?? text);
    if (new RegExp(rules.fossil_place_request).test(locationPattern) && locations.size <= 1) {
      const labels = [...locations];
      if (followup && !hasNamedSite(record.places, labels, followup[2])) return null;
      return { fact: "place", locations: labels };
    }
  }
  const sites = record.places.map(siteLabels);
  const name = text.match(rules.site_name_context);
  if (name) {
    const label = geography.get(name[1]) ?? name[1];
    if (!hasNamedSite(record.places, [label], name[2])) return null;
    return { fact: "place", locations: [label] };
  }
  const place = text.match(rules.site_context);
  if (place) {
    const term = place[1] || place[2];
    const label = geography.get(term) ?? term;
    if (!sites.some(labels => labels.includes(label))) return null;
    return { fact: "place", locations: [label] };
  }
  const choice = text.match(rules.age_choice);
  if (choice) {
    const site = choice[1];
    if (site && (sites.length !== 1 || !sites[0].some(label =>
      label === site || (site.length >= 5 && label.startsWith(site + " "))))) return null;
    if (record.disputedEpoch || !choice.slice(2).some(p => hasPhrase(normalizeSearchText(record.period), p))) return null;
    return { fact: "age", locations: [] };
  }
  const dispute = text.match(rules.age_dispute);
  if (dispute) {
    const note = normalizeSearchText(record.ageNote ?? "");
    if (!record.disputedEpoch || !dispute.slice(1, 3).every(epoch => hasPhrase(note, epoch + " " + dispute[3]))) return null;
    return { fact: "age", locations: [] };
  }
}

function oldestRecords(taxa: SearchTaxon[]): DinoAnswer {
  const dates = [];
  for (const { slug } of taxa) {
    if (!liveSlugs.has(slug)) continue;
    const age = getTaxon(slug)?.temporalRange?.maxMa;
    const fact = getDinoFacts(slug);
    // A ranking needs a cited date for every candidate, including ties.
    if (age === undefined || !fact?.ageSources.length) return { kind: "unsupported" };
    dates.push({ fact, age });
  }
  if (!dates.length) return { kind: "unsupported" };
  const oldest = Math.max(...dates.map(row => row.age));
  const items = dates.filter(row => row.age === oldest).map(row => row.fact);
  return { kind: "list", heading: "Oldest fossil records in this atlas",
    summary: "The earliest reported date is about " + oldest + " million years ago.",
    items, sources: items.flatMap(row => row.ageSources) };
}

export function answerDinoQuestion(query: string, taxa: SearchTaxon[]): DinoAnswer {
  const text = normalizeDinoQuestion(query);
  if (!text) return { kind: "name" };
  const subject = findSubject(text, taxa, true);
  if (!subject) {
    const terms = readerGlossary(text)?.map(key => glossaryEntries[key]);
    if (terms) return { kind: "definition", heading: terms.map(term => term.title).join(" and "),
      summary: terms.map(term => term.summary).join(" "), sources: terms.flatMap(term => term.sources), items: [] };
    const correction = correctReaderSubject(text);
    if (correction) {
      const fact = getDinoFacts(correction.slug);
      const direct = fact && speciesAnswer(fact, removePhrase(text, correction.token));
      if (direct?.kind === "species") return { ...direct, heading: "Showing results for " + direct.heading };
    }
    if (readerAgeOperation(text, 0) === "oldest") return oldestRecords(taxa);
  }
  const projection = !subject && readerCatalogProjection(text);
  const withDiet = projection && projection.projection === "diet" && !projection.single;
  const subjectText = subject?.rest ?? (withDiet ? projection.predicate : text);
  const subjectFact = subject && getDinoFacts(subject.slug);
  if (subject) {
    if (!subjectText) return { kind: "name" };
    if (!subjectFact) return { kind: "unsupported" };
    const context = contextualFact(subjectText, subject.slug);
    if (context === null) return { kind: "unsupported" };
    if (context?.fact === "age" && subjectFact.ageSources.length) {
      return { kind: "species", heading: subjectFact.name, summary: whenItLived(subjectFact),
        sources: subjectFact.ageSources, items: [subjectFact] };
    }
    if (context?.fact === "diet" && subjectFact.dietSources.length) {
      return { kind: "species", heading: subjectFact.name, summary: subjectFact.dietAnswer,
        sources: subjectFact.dietSources, items: [subjectFact] };
    }
    if (context?.fact === "place") {
      const places = subjectFact.places.filter(site => context.locations.every(label => matchesPlace(site, label)));
      if (!places.length) return { kind: "empty", heading: "No matching fossil sites",
        summary: "DinoWiki has no fossil sites listed for that combination.", items: [] };
      return { kind: "species", heading: subjectFact.name, summary: "Recorded fossil sites",
        items: [{ ...subjectFact, places }] };
    }
    const comparison = compareAges(subjectFact, subjectText, taxa);
    if (comparison) return comparison;
    const exclusion = checkFossilExclusion(subjectFact, subjectText);
    if (exclusion) return exclusion;
    const direct = speciesAnswer(subjectFact, subjectText);
    if (direct) return direct;
  }
  const constraints = catalogConstraints(subjectText, true, asksAboutObservedSites(query));
  let { rest } = constraints;
  const { locations, excludedLocations, period, diet, allowedGroups } = constraints;
  const filters = Boolean(locations.size || excludedLocations.size || period || diet || allowedGroups);
  if (!filters) {
    const unknown = !subject && (text.match(readerPlaceTail) || text.match(/^(?:dinosaurs?|dinos?) (?:are |were |lived |come |came )?(?:from|in) (?:the )?([a-z]+(?: [a-z]+){0,4})$/));
    if (unknown && !/\b(?:and|or|not|with|have|had|only|never|outside|during|before|after)\b/.test(unknown[1])) {
      const label = correctPlace(unknown[1]);
      if (label) {
        const result = answerDinoQuestion("Which dinosaurs are from " + label + "?", taxa);
        if (result.kind === "list") return { ...result, summary: "Showing fossil sites in " + placeLabels.get(label) + "." };
        return result;
      }
      return { kind: "unresolved", heading: "Place name unresolved",
        summary: "DinoWiki couldn’t match the place name “" + unknown[1] + "”.", items: [] };
    }
    return { kind: subject || /\s/.test(text) ? "unsupported" : "name" };
  }
  const anyPlace = /\bor\b/.test(rest);
  if (anyPlace && (locations.size < 2 || excludedLocations.size || period || diet ||
      !/\+ +or +(?:in +)?\+/.test(constraints.locationPattern) || (rest.match(/\bor\b/g)?.length ?? 0) !== 1)) return { kind: "unsupported" };
  if (locations.size) {
    rest = rest.replace(/\bfossil (?:sites?|locations?)(?: for)?\b/g, "fossils");
    if (subjectFact && asksForFossilLocations(rest)) {
      rest = "";
    } else {
      rest = rest.replace(/^where(?:abouts)? (?:exactly )?/, "").replace(/ and where(?: exactly)?\s*$/, "")
        .replace(/\bthe country$/, "");
    }
  }
  const count = !subject && /^(?:how many) (?:dinosaurs?|dinos?|species)\b/.test(rest);
  if (count) rest = rest.replace(/^how many /, "");
  if (locations.size) rest = rest.replace(/\baround\b/g, " ");
  const remaining = rest.replace(/\b(?:which|what|dinosaurs?|dinos?|species|ones|fossils?|have|has|had|been|that|we|can|you|i|name|some|any|please|list|show|me|all|the|a|an|are|were|was|is|did|do|does|found|discovered|known|find|live|lived|come|comes|came|both|in|from|during|of|period|and|or|there|on|continent)\b/g, " ").trim();
  if (remaining) return { kind: "unsupported" };

  if (subjectFact && !locations.size && !excludedLocations.size && !allowedGroups) {
    if (diet === "predator" && !period) {
      if (!subjectFact.predatorSource) return { kind: "unsupported" };
      return { kind: "species", heading: subjectFact.name, summary: "It is described as a predator.",
        sources: [{ label: "Evidence for predation", href: subjectFact.predatorSource }], items: [subjectFact] };
    }
    if (diet && !period) {
      return { kind: "species", heading: subjectFact.name, summary: subjectFact.dietAnswer, sources: subjectFact.dietSources, items: [subjectFact] };
    }
    if (period && !diet) {
      const otherEpoch = normalizeSearchText(subjectFact.otherCatalogEpoch ?? "");
      const disputed = subjectFact.disputedEpoch && period[2] === "cretaceous" && ["early", "late"].includes(period[1]);
      if (disputed || hasPhrase(otherEpoch, period[0])) {
        return { kind: "species", heading: subjectFact.name, summary: whenItLived(subjectFact), sources: subjectFact.ageSources, items: [subjectFact] };
      }
    }
  }
  const items = matchingFacts(taxa, subjectFact, constraints, anyPlace, withDiet);
  if (withDiet && items.some(item => !item.feedingEvidence)) return { kind: "unsupported" };
  if (!items.length) {
    const singlePlace = !subjectFact && locations.size === 1 && !excludedLocations.size && !period && !diet && !allowedGroups;
    const label = singlePlace ? placeLabels.get([...locations][0]) : undefined;
    return { kind: "empty", heading: "No matching dinosaurs in this atlas",
      summary: label ? "DinoWiki has no fossil sites listed for " + label + "." :
        "The fossil sites and facts on file don’t show a match for that combination.", items };
  }
  if (subjectFact) {
    if (locations.size || excludedLocations.size) return { kind: "species", heading: subjectFact.name, summary: "Its fossils have been reported at the sites below.", items };
    if (diet) return { kind: "species", heading: subjectFact.name, summary: subjectFact.dietAnswer, sources: subjectFact.dietSources, items };
    if (allowedGroups) return { kind: "species", heading: subjectFact.name, summary: `${subjectFact.name} is classified as ${/^[aeiou]/.test(subjectFact.kind) ? "an" : "a"} ${subjectFact.kind}.`, sources: subjectFact.groupSources, items };
    return { kind: "species", heading: subjectFact.name, summary: whenItLived(subjectFact), sources: subjectFact.ageSources, items };
  }
  const groupBy = locations.size === 1 && locations.has("americas") ? "continent" : undefined;
  return { kind: "list", groupBy, includeDiet: withDiet, heading: groupBy ? "Fossil finds in the Americas" :
    items.length + (items.length === 1 ? " dinosaur" : " dinosaurs") + " in this atlas",
    summary: diet === "predator" ? "The linked sources identify these dinosaurs as predators."
      : locations.size || excludedLocations.size ? "Here’s where their fossils were found." : "These species match your question.", items };
}
