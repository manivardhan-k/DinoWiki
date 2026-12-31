import sites from "../../data/taxa/fossil-sites.json";
import additionalSpecies from "../../services/ml/sources/pbdb-model-taxa.json";
import snapshot from "../../services/ml/sources/pbdb-taxa.json";
import { getTaxon, listTaxa } from "./repository";

const countries: Record<string, [string, string]> = {
  AR: ["Argentina", "South America"], BE: ["Belgium", "Europe"], CA: ["Canada", "North America"],
  CH: ["Switzerland", "Europe"], CN: ["China", "Asia"], DE: ["Germany", "Europe"],
  EG: ["Egypt", "Africa"], ES: ["Spain", "Europe"], FR: ["France", "Europe"],
  MA: ["Morocco", "Africa"], MN: ["Mongolia", "Asia"], NE: ["Niger", "Africa"],
  TZ: ["Tanzania", "Africa"], UK: ["United Kingdom", "Europe"], US: ["United States", "North America"],
};

export const groups: Record<string, string> = {
  ankylosaur: "armored dinosaur with a tail club", beaked: "beaked theropod", ceratopsian: "beaked relative of Triceratops",
  domeHead: "dome-headed dinosaur", duckbill: "duck-billed dinosaur", earlyBird: "early bird",
  earlyDinosaur: "early two-legged dinosaur", horned: "horned dinosaur", nodosaur: "armored nodosaur", ornithopod: "beaked plant eater",
  ostrichLike: "ostrich-like dinosaur", raptor: "raptor", sauropod: "long-necked sauropod",
  sauropodomorph: "early long-necked dinosaur", spinosaur: "long-snouted dinosaur",
  stegosaur: "spiky, armored dinosaur", therizinosaur: "long-clawed theropod", theropod: "two-legged theropod",
  tyrannosaur: "tyrannosaur",
};

export interface FossilPlace {
  place: string;
  country: string;
  continent: string;
  sourceUrl: string;
}

export interface FactSource {
  label: string;
  href: string;
}

export interface DinoFacts {
  slug: string;
  name: string;
  period: string;
  age?: { label: string; sourceUrl?: string; sites?: string };
  ageSources: FactSource[];
  ageNote?: string;
  otherCatalogEpoch?: string;
  disputedEpoch?: boolean;
  group: string;
  kind: string;
  groupSources: FactSource[];
  diet: string;
  dietBasis?: string;
  dietAnswer: string;
  dietSources: FactSource[];
  predatorSource?: string;
  places: FossilPlace[];
}

// Each source explicitly identifies the species as a predator. A catalog diet
// inherited from related animals does not establish how the species got food.
const predatorSources: Record<string, string> = {
  "spinosaurus-aegyptiacus": "https://doi.org/10.1126/science.1258750",
  "suchomimus-tenerensis": "https://doi.org/10.1126/science.282.5392.1298",
  "tyrannosaurus-rex": "https://doi.org/10.1073/pnas.1216534110",
  "utahraptor-ostrommaysi": "https://nhmu.utah.edu/articles/exploring-dinosaurs-z",
  "yutyrannus-huali": "https://australian.museum/learn/dinosaurs/fact-sheets/yutyrannus-huali/",
};

const dietDetails: Record<string, [string, string, string]> = {
  "microraptor-gui": ["meat eater", "It ate small animals. A fossil identified as this species preserves the bones of a bird inside its body.", "https://pubmed.ncbi.nlm.nih.gov/22106278/"],
  "mussaurus-patagonicus": ["plant eater", "It ate plants. The exact plants are unknown.", "https://www.nhm.ac.uk/discover/dino-directory/mussaurus.html"],
  "pachycephalosaurus-wyomingensis": ["likely plant eater", "It probably ate plants. Some of its front teeth suggest it may also have eaten meat.", "https://www.nhm.ac.uk/discover/dino-directory/pachycephalosaurus.html"],
  "nothronychus-graffami": ["likely plant eater", "It probably ate mainly plants, judging by its body and the anatomy of related dinosaurs. Its exact diet is uncertain.", "https://pubmed.ncbi.nlm.nih.gov/19605396/"],
  "baryonyx-walkeri": ["meat eater", "One Baryonyx fossil preserved fish remains and bones attributed to a young plant-eating dinosaur. This meal cannot tell us whether it caught or scavenged the food.", "/taxa/baryonyx-walkeri#claim-baryonyx-meal"],
  "deinocheirus-mirificus": ["mixed diet", "It ate both plants and animals. Fish remains were found with stomach stones in one specimen.", "https://doi.org/10.1038/nature13874"],
  "gallimimus-bullatus": ["likely mixed diet", "It probably ate both plants and animals. Its exact diet is still debated.", "https://www.nhm.ac.uk/discover/dino-directory/gallimimus.html"],
  "oviraptor-philoceratops": ["likely mixed diet", "Its beak may have handled both plants and animals. The museum suggests a mixed diet. The fossil catalog lists it as a plant eater.", "https://www.nhm.ac.uk/discover/dino-directory/oviraptor.html"],
  "herrerasaurus-ischigualastensis": ["meat eater", "It ate other animals.", "https://www.nhm.ac.uk/discover/dino-directory/herrerasaurus.html"],
  "suchomimus-tenerensis": ["meat eater", "It ate fish. Its narrow snout and teeth helped it catch them.", "https://paulsereno.uchicago.edu/expeditions/niger_1997/"],
  "triceratops-horridus": ["plant eater", "It ate plants.", "/taxa/triceratops-horridus#time-place"],
  "tyrannosaurus-rex": ["meat eater", "It ate other animals.", "/taxa/tyrannosaurus-rex#time-place"],
};

// These estimates come from dated fossils or the reviewed atlas dossiers.
const ageEstimates: Record<string, NonNullable<DinoFacts["age"]>> = {
  "tyrannosaurus-rex": { label: "about 68–66 million years ago", sourceUrl: "/taxa/tyrannosaurus-rex#time-place" },
  "triceratops-horridus": { label: "about 68–66 million years ago", sourceUrl: "/taxa/triceratops-horridus#time-place" },
  "spinosaurus-aegyptiacus": { sites: "The listed fossil sites in Egypt and Morocco", label: "about 100–94 million years ago" },
  "suchomimus-tenerensis": { sites: "The fossil beds at Gadoufaoua", label: "about 110 million years ago", sourceUrl: "https://paulsereno.uchicago.edu/expeditions/niger_1997/" },
  "kentrosaurus-aethiopicus": { sites: "The fossil beds at Tendaguru", label: "about 150 million years ago", sourceUrl: "https://www.emuseum.uni-tuebingen.de/objects/38745/kentrosaurus-aethiopicus-reptilia-dinosauria-stegosaurida" },
  "mussaurus-patagonicus": { sites: "The fossil beds at Laguna Colorada", label: "about 193 million years ago", sourceUrl: "https://doi.org/10.1038/s41598-021-99176-1" },
};

const records = new Map([...snapshot.records, ...additionalSpecies.records].map(record => [record.accepted_name, record]));
const additionalNames = new Set<string>(additionalSpecies.records.map(record => record.accepted_name));
const siteIndex: Record<string, (typeof sites)[keyof typeof sites]> = sites;

const widerCatalogIntervals = new Map([
  ["acrocanthosaurus-atokensis", "Late Cretaceous"],
  ["deinonychus-antirrhopus", "Late Cretaceous"],
  ["iguanodon-bernissartensis", "Late Jurassic"],
  ["megalosaurus-bucklandii", "Early Cretaceous"],
  ["spinosaurus-aegyptiacus", "Early Cretaceous"],
]);

export function whenItLived(facts: DinoFacts) {
  let summary: string;
  if (facts.disputedEpoch) {
    summary = `${facts.name} lived during the ${facts.period}.`;
  } else if (facts.age) {
    summary = `${facts.age.sites ?? "Its fossils"} date to the ${facts.period}, ${facts.age.label}.`;
  } else {
    summary = facts.places.length === 1
      ? `The listed fossil site dates to the ${facts.period}.`
      : `The listed fossil sites date to the ${facts.period}.`;
  }
  return facts.ageNote ? `${summary} ${facts.ageNote}` : summary;
}

function museumGuide(genus: string): FactSource {
  return { label: `Museum guide to ${genus}`, href: `https://www.nhm.ac.uk/discover/dino-directory/${genus.toLowerCase()}.html` };
}

function dateEvidence(slug: string, places: FossilPlace[], taxonId?: string) {
  const age = ageEstimates[slug];
  const disputedEpoch = slug === "argentinosaurus-huinculensis" || slug === "giganotosaurus-carolinii";
  const sources: FactSource[] = [];
  if (!age || age.sites) {
    for (const site of places) {
      sources.push({ label: places.length === 1 ? "Fossil site record" : site.place, href: site.sourceUrl });
    }
  }
  if (age?.sourceUrl) sources.push({ label: "Age source", href: age.sourceUrl });
  const extraInterval = widerCatalogIntervals.get(slug);
  let ageNote: string | undefined;
  if (extraInterval && taxonId) {
    ageNote = `The species catalog also includes reports from the ${extraInterval}.`;
    sources.push({ label: "Species catalog", href: `https://paleobiodb.org/data1.2/taxa/single.json?id=${taxonId}&vocab=pbdb&show=app` });
  } else if (disputedEpoch) {
    ageNote = "The fossil-site record places the find in the Early Cretaceous. The Natural History Museum gives a Late Cretaceous age.";
    sources.push({ label: "Museum age estimate", href: `https://www.nhm.ac.uk/discover/dino-directory/${slug.split("-")[0]}.html` });
  }
  return { age, ageSources: sources, ageNote, otherCatalogEpoch: extraInterval, disputedEpoch };
}

function dietEvidence(slug: string, species: string) {
  const record = records.get(species);
  const dossierSource = { label: "Dinosaur research record", href: `/taxa/${slug}#time-place` };
  const sources: FactSource[] = [];
  if (record?.diet && record.diet_basis) sources.push({
    label: "Catalog diet", href: `https://paleobiodb.org/data1.2/taxa/single.json?id=${record.accepted_no}&vocab=pbdb&show=ecospace,etbasis`,
  });
  const detail = dietDetails[slug];
  if (detail) {
    const [diet, dietAnswer, href] = detail;
    sources.unshift({ label: "Diet source", href });
    return { diet, dietAnswer, dietSources: sources };
  }
  if (!record?.diet_basis) {
    const dossier = additionalNames.has(species) && getTaxon(slug);
    if (dossier && /^herbivore\b/i.test(dossier.diet)) {
      return { diet: "likely plant eater", dietAnswer: "It likely ate plants, based on its teeth and relatives.", dietSources: [dossierSource] };
    }
    return { diet: "", dietAnswer: "Its diet is still uncertain.", dietSources: sources };
  }
  const plants = record.diet === "herbivore";
  const animals = record.diet.includes("carnivore") || record.diet === "piscivore, insectivore";
  if (!plants && !animals) return { diet: "", dietAnswer: "Its diet is still uncertain.", dietSources: sources };

  sources.push(additionalNames.has(species) ? dossierSource : museumGuide(record.genus));
  const diet = plants ? "plant eater" : "meat eater";
  const food = record.diet === "piscivore, insectivore" ? "small animals such as fish and insects" : plants ? "plants" : "other animals";
  if (record.diet_basis === species) return { diet, dietAnswer: `The fossil catalog lists it as a ${diet}.`, dietSources: sources };
  const basis = record.diet_basis === record.genus ? "its genus" : "its wider group of relatives";
  return { diet: `likely ${diet}`, dietAnswer: `It likely ate ${food}. The fossil catalog bases this on ${basis}.`, dietSources: sources };
}

const facts = new Map<string, DinoFacts>();
for (const taxon of listTaxa({ includeArchived: true })) {
  const record = siteIndex[taxon.slug];
  if (!record) continue;
  const places = record.sites.map(site => {
    const [country, continent] = countries[site.countryCode];
    return { place: site.place, country, continent,
      sourceUrl: `https://paleobiodb.org/data1.2/occs/single.json?id=${site.occurrence}&vocab=pbdb&show=loc,strat,ref,coll` };
  });
  const taxonId = records.get(taxon.scientificName)?.accepted_no;
  const genus = taxon.scientificName.split(" ")[0];
  const groupSources: FactSource[] = taxonId ? [
    additionalNames.has(taxon.scientificName) ? { label: "Dinosaur research record", href: `/taxa/${taxon.slug}#overview` } : museumGuide(genus),
    { label: "Species classification", href: `https://paleobiodb.org/data1.2/taxa/list.json?id=${taxonId}&rel=all_parents&vocab=pbdb&show=class` },
  ] : [{ label: "Classification source", href: `/taxa/${taxon.slug}#overview` }];
  facts.set(taxon.slug, {
    slug: taxon.slug,
    name: taxon.commonName ?? taxon.scientificName.split(" ")[0],
    period: record.period,
    group: record.group,
    kind: groups[record.group],
    groupSources,
    predatorSource: predatorSources[taxon.slug],
    places,
    ...dateEvidence(taxon.slug, places, taxonId),
    ...dietEvidence(taxon.slug, taxon.scientificName),
    dietBasis: records.get(taxon.scientificName)?.diet_basis || undefined,
  });
}

export function getDinoFacts(slug: string) {
  return facts.get(slug);
}
