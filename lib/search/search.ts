import type { PublicationStatus, SearchTaxon } from "../content/schemas";

export interface SearchResult extends SearchTaxon {
  matchedOn: "scientificName" | "commonName" | "alias";
  score: number;
}

type MatchedOn = SearchResult["matchedOn"];

const availabilityRank: Record<PublicationStatus, number> = {
  reconstruction_available: 3,
  research_available: 2,
  index_only: 1,
};

const exactScore: Record<MatchedOn, number> = {
  scientificName: 1_000,
  commonName: 975,
  alias: 925,
};

const fieldBonus: Record<MatchedOn, number> = {
  scientificName: 30,
  commonName: 20,
  alias: 10,
};

export function normalizeSearchText(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase()
    .replace(/[\p{P}\p{S}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isOrderedWordPrefix(query: string, candidate: string): boolean {
  const queryWords = query.split(" ");
  const candidateWords = candidate.split(" ");
  let candidateIndex = 0;

  for (const queryWord of queryWords) {
    const matchIndex = candidateWords.findIndex(
      (candidateWord, index) =>
        index >= candidateIndex && candidateWord.startsWith(queryWord),
    );
    if (matchIndex === -1) return false;
    candidateIndex = matchIndex + 1;
  }

  return true;
}

function scoreCandidate(
  query: string,
  candidate: string,
  matchedOn: MatchedOn,
): number | null {
  if (!candidate) return null;
  if (candidate === query) return exactScore[matchedOn];
  if (isOrderedWordPrefix(query, candidate)) return 800 + fieldBonus[matchedOn];
  if (candidate.startsWith(query)) return 700 + fieldBonus[matchedOn];
  if (candidate.includes(query)) return 600 + fieldBonus[matchedOn];
  return null;
}

function bestMatch(taxon: SearchTaxon, query: string): Pick<SearchResult, "matchedOn" | "score"> | null {
  const fields: Array<{ matchedOn: MatchedOn; value: string | null }> = [
    { matchedOn: "scientificName", value: taxon.scientificName },
    { matchedOn: "commonName", value: taxon.commonName },
    ...taxon.aliases.map((value) => ({ matchedOn: "alias" as const, value })),
  ];

  let best: Pick<SearchResult, "matchedOn" | "score"> | null = null;
  for (const field of fields) {
    const score = scoreCandidate(query, normalizeSearchText(field.value ?? ""), field.matchedOn);
    if (score !== null && (!best || score > best.score)) {
      best = { matchedOn: field.matchedOn, score };
    }
  }
  return best;
}

export function searchTaxa(
  query: string,
  taxa: SearchTaxon[],
  limit = Number.POSITIVE_INFINITY,
): SearchResult[] {
  const normalizedQuery = normalizeSearchText(query);
  const normalizedLimit = Number.isFinite(limit)
    ? Math.max(0, Math.floor(limit))
    : Number.POSITIVE_INFINITY;

  if (!normalizedQuery || normalizedLimit === 0) return [];

  return taxa
    .flatMap((taxon) => {
      const match = bestMatch(taxon, normalizedQuery);
      return match ? [{ ...taxon, ...match }] : [];
    })
    .sort((left, right) => {
      if (left.score !== right.score) return right.score - left.score;

      const statusDifference = availabilityRank[right.status] - availabilityRank[left.status];
      if (statusDifference !== 0) return statusDifference;

      const nameDifference = left.scientificName.localeCompare(right.scientificName);
      return nameDifference || left.slug.localeCompare(right.slug);
    })
    .slice(0, normalizedLimit);
}
