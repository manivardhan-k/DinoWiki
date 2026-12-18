import rules from "../../services/ml/dinowiki_ml/reader_query_rules.json";
import terms from "../../services/ml/dinowiki_ml/measurement_terms.json";
import { listTaxa } from "../content/repository";
import type { SearchTaxon } from "../content/schemas";
import { correctReaderSubject, normalizeReaderQuery, readerCatalogProjection, readerNames, readerPronoun } from "../discovery/reader-query";
import { answerDinoQuestion, contextualFact, type CatalogAnswer } from "./dino-answers";

const taxa = listTaxa({ includeArchived: true });

export function hasPhrase(text: string, phrase: string) {
  return (" " + text + " ").includes(" " + phrase + " ");
}

export function readerSubjects(text: string) {
  let rest = normalizeReaderQuery(text);
  const slugs = new Set<string>();
  for (const name of readerNames) {
    if (!hasPhrase(rest, name.phrase)) continue;
    for (const same of readerNames) if (same.phrase === name.phrase) slugs.add(same.slug);
    rest = (" " + rest + " ").replaceAll(" " + name.phrase + " ", " ").trim();
  }
  const correction = slugs.size ? undefined : correctReaderSubject(rest);
  if (correction) {
    slugs.add(correction.slug);
    rest = (" " + rest + " ").replace(" " + correction.token + " ", " ").trim();
  }
  return { slugs, rest: rest.replace(/\s+/g, " "), correction };
}

const questionStart = new RegExp("^" + rules.question_start, "i");
const splitAtQuestion = new RegExp("(?:[?;]\\s*|,?\\s+and\\s+(?:also\\s+)?)(?=" + rules.question_start + ")", "i");
const sharedConstraint = new RegExp(rules.shared_constraint, "i");

export function readerSpans(query: string) {
  const spans = query.split(splitAtQuestion).map(span => span.trim().replace(/[?,;]+$/, "").trim());
  if (spans.length > 6 || spans.some(span => !span)) return [query];
  if (spans.length === 1) return spans;
  const { slugs, rest } = readerSubjects(query);
  if (spans.length === 2 && slugs.size === 1 && new RegExp(rules.site_name_followup).test(rest) &&
      contextualFact(rest, [...slugs][0])?.fact === "place") return [query];
  const projection = !slugs.size && readerCatalogProjection(normalizeReaderQuery(query));
  if ((projection && projection.projection && !projection.single) || spans.some(span => !questionStart.test(span)) ||
      sharedConstraint.test(spans[0]) || (/^how many /i.test(spans[0]) && readerSubjects(spans[0]).slugs.size !== 1)) {
    return [query];
  }
  return spans;
}

const specific = new RegExp(rules.specific_subject + "|\\b(?:" + Object.values(terms.stages).join("|") + ")\\b", "i");
const individual = new RegExp(rules.named_individual);
const bodyPart = new RegExp("\\b(?:" + Object.values(terms.parts).join("|") + ")\\b", "i");
const objectPronoun = new RegExp(rules.object_pronoun, "i");
const skinAppearance = new RegExp(rules.skin_appearance, "i");

// Compute the expected subjects once, independently of a server's answer.
export function readerClauses(query: string) {
  let previous: string[] = [];
  let ambiguous = false;
  return readerSpans(query).map((span, index, spans) => {
    const { slugs, correction } = readerSubjects(span);
    const inherited = !slugs.size && previous.length === 1 && readerPronoun.test(span);
    if (inherited) {
      const prior = spans[index - 1];
      const anatomy = skinAppearance.test(span) ? prior.replace(/\bscales?\b/gi, "") : prior;
      ambiguous ||= specific.test(prior) || individual.test(prior) || bodyPart.test(anatomy) && objectPronoun.test(span);
    } else {
      previous = [...slugs];
      ambiguous = false;
    }
    return { span, named: previous, inherited, ambiguous, correction };
  });
}

export interface LocalReaderPart {
  span: string;
  answer: CatalogAnswer | null;
}

export function localReaderAnswers(query: string, availableTaxa: SearchTaxon[]): LocalReaderPart[] {
  return readerClauses(query).map(({ span, named, inherited, ambiguous }) => {
    if (ambiguous) return { span, answer: null };
    const subject = inherited ? " " + taxa.find(taxon => taxon.slug === named[0])!.scientificName : "";
    const answer = answerDinoQuestion(span + subject, availableTaxa);
    return { span, answer: "items" in answer && answer.kind !== "unresolved" ? answer : null };
  });
}
