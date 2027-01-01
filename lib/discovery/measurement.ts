import { z } from "zod";
import terms from "../../services/ml/dinowiki_ml/measurement_terms.json";

const units = {
  mm: ["length", .001, "mm|millimet(?:er|re)s?"],
  cm: ["length", .01, "cm|centimet(?:er|re)s?"],
  m: ["length", 1, "m|met(?:er|re)s?"],
  ft: ["length", .3048, "ft\\.?|feet|foot"],
  in: ["length", .0254, "inch(?:es)?"],
  g: ["mass", .001, "g|grams?"],
  kg: ["mass", 1, "kg|kilograms?"],
  t: ["mass", 1000, "t|tonnes?|metric ton(?:ne)?s?"],
  lb: ["mass", .45359237, "lbs?\\.?|pounds?"],
  N: ["force", 1, "N|newtons?"],
  kN: ["force", 1000, "kN|kilonewtons?"],
  mN: ["force", .001, "mN|millinewtons?"],
  days: ["duration", 1, "days?"],
  years: ["duration", 365.25, "years?|yrs?"],
  "%": ["fraction", 1, "%|per cent|percent"],
} as const;
const unit = z.enum(Object.keys(units) as [keyof typeof units, ...(keyof typeof units)[]]);
const reading = z.object({
  evidence_id: z.string().min(1),
  value_text: z.string().min(1).max(100),
  unit,
  low: z.number().positive().nullable(),
  high: z.number().positive().nullable(),
  context: z.string().min(1).max(140).nullish(),
});
export const measurementSchema = z.object({
  label: z.string().regex(/^[a-z ]{3,40}$/),
  operation: z.enum(["value", "comparison", "difference", "ratio", "spread", "overlap"]),
  unit,
  lower_first: z.boolean(),
  values: z.array(reading).min(1).max(3),
  endpoint: z.enum(["low", "high"]).nullish(),
  time_ids: z.array(z.string().min(1)).length(2).or(z.tuple([])).optional(),
});
export type MeasurementAnswer = z.infer<typeof measurementSchema>;
type Reading = z.infer<typeof reading>;
type Unit = keyof typeof units;

export function requestedMeasurementUnit(text: string) {
  return (Object.keys(units) as Unit[]).find(key => new RegExp(
    "\\b(?:in|to|as|many|expressed in) (?:"
    + units[key][2] + ")(?![a-z])", "i",
  ).test(text));
}

const numberPattern = "(?:\\d{1,3}(?:[,\\u00a0\\u2009\\u202f ]\\d{3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?)";
const lowerLimits = new Set(["at least", "more than", "over", ">", "≥"]);
const upperLimits = new Set(["up to", "at most", "less than", "under", "<", "≤"]);

// Parse the signed quantity in its original context. Starting the parse at
// value_text would accept the right endpoint of a range or strip a bound.
const quantities = new RegExp(
  `(?<![\\w.,])(up to|at most|less than|at least|more than|over|under|[<>≤≥])?[ ~∼≈]*` +
  `(?:(?:about|approximately|roughly|around)\\s+)?(${numberPattern})(?:\\s*(?:to|and|[-–—−‒])\\s*(${numberPattern}))?\\s*` +
  `[-‑]?(${Object.values(units).map(item => item[2]).join("|")})(?![\\w/−²³^]|\\s+m(?:[−^]|\\d))( or (?:more|less)\\b)?`, "gi",
);

type Citation = { text: string; title: string; record_type: string };
const matchesTerm = (text: string, forms: string) => new RegExp(`\\b(?:${forms})\\b`, "i").test(text);
const axes: Record<string, string> = { ...terms.dimensions, mass: "mass(?:es)?|weights?|weigh(?:ed|s|ing)?" };
const parts: Record<string, string> = terms.parts;
const namedMountLength = /^[A-Z][a-z]+(?:['’]s)? mount(?:ed)? length$/;
const namedEstimatedLength = new RegExp(
  "^Estimated length of the (?:" + Object.values(terms.stages).join("|") + ") [A-Z][a-z]+$",
);

const limbHeading = new RegExp("^" + terms.limbHeading + "$", "i");

function supportsLabel(label: string, dimension: string, quote: string, value: Reading, source?: Citation) {
  const position = quote.indexOf(value.value_text);
  const vicinity = quote.slice(Math.max(0, position - 120), position + value.value_text.length + 48);
  for (const [stage, forms] of Object.entries(terms.stages)) {
    if (!label.startsWith(stage + " ")) continue;
    if (!matchesTerm(vicinity.replace(/\bsub[ -]adult/gi, "subadult"), forms)) return false;
    label = label.slice(stage.length + 1);
    break;
  }
  const context = source?.record_type === "field" ? source.title
    : source?.record_type === "claim" ? `${source.title} ${quote}` : quote;
  if (dimension === "force") return (label === "bite force" && /\bbite forces?\b/i.test(context))
    || (label === "jaw muscle force" && /\b(?:jaw )?muscle forces?\b/i.test(context));
  if (dimension === "duration") {
    if (label === "lifespan") return /\b(?:life ?span|life expectancy)\b/i.test(context);
    if (label === "age at death") return /\b(?:age at death|died at|aged)\b/i.test(context);
    return label === "tooth formation time" && /\b(?:teeth|tooth|dental)\b/i.test(context) && /\b(?:form|develop)/i.test(context);
  }
  if (label.startsWith("flank ") && dimension === "length") {
    if (!value.context || position < 0) return false;
    if (label === "flank background scale size") {
      const before = quote.slice(0, position);
      const mention = before.lastIndexOf(value.context);
      return mention >= 0 && /\b(?:basement|background) scales?\b/i.test(quote)
        && /^\s+(?:which,?\s+)?(?:with|has|have)\s+(?:a\s+)?(?:diameter|width)(?:\s+of)?\s*$/i
          .test(before.slice(mention + value.context.length));
    }
    if (label !== "flank feature scale size" || !/\bfeature scales?\b/i.test(quote)) return false;
    const following = quote.slice(position + value.value_text.length);
    const next = following.search(quantities);
    return following.slice(0, next < 0 ? undefined : next).includes(value.context);
  }
  const withoutTail = label.endsWith(" excluding tail");
  if (withoutTail && !/\b(?:without|excluding|minus|not counting|base of) (?:its |the )?tail\b/i.test(context)) return false;
  const metric = label.replace(/ excluding tail$/, "");
  const axis = metric.slice(metric.lastIndexOf(" ") + 1);
  if (!Object.hasOwn(axes, axis) || dimension !== (axis === "mass" ? "mass" : "length")) return false;
  const object = metric.slice(0, -axis.length - 1);
  const hasAxis = matchesTerm(context, axes[axis]);
  if (source?.record_type === "field" && (namedMountLength.test(source.title) || namedEstimatedLength.test(source.title))) {
    const tail = quote.slice(position + value.value_text.length).trim();
    const alternate = tail.startsWith("(") && tail.endsWith(")") ? tail.slice(1, -1) : "";
    return dimension === "length" && axis === "length" && object === "body" && position >= 0
      && value.context === source.title && quote.slice(0, position).trim() === source.title + ":"
      && (!tail || Array.from(alternate.matchAll(quantities)).some(m => m[0] === alternate));
  }
  if (object === "body") {
    if (!hasAxis) return false;
    if (source?.record_type === "field") return !Object.values(parts).some(forms => matchesTerm(context, forms));
    if (axis === "length" && /\btotal length\b/i.test(vicinity) && !Object.values(parts).some(forms => matchesTerm(vicinity, forms))) return true;
    return /\b(?:body|overall|adult|individual|mounted|mount|skeleton|weigh(?:ed|s|ing)?)\b/i.test(context);
  }
  // A general heading must be followed by an explicit bone, value and
  // dimension in a single field. Never use it as a whole-limb estimate.
  const limb = source?.record_type === "field" && source.title.match(limbHeading)?.[1].toLowerCase().replace(/[ -]/g, "");
  if (limb && source) {
    const bones = limb === "limb" ? Object.values(terms.limbBones).flat()
      : terms.limbBones[limb as keyof typeof terms.limbBones];
    const before = quote.slice(0, position);
    if (!bones?.includes(object) || !parts[object] || !before.startsWith(source.title + ":")) return false;
    return dimension === "length" && position > 0 && before.search(quantities) < 0 &&
      new RegExp("^\\s*(?:(?:the|left|right) )*(?:" + parts[object] + ")(?: is| was| measures?| measured)?\\s*$", "i")
        .test(before.slice(source.title.length + 1)) &&
      new RegExp("^\\s+(?:" + axes[axis] + ")\\b", "i").test(quote.slice(position + value.value_text.length));
  }
  const objects = object.split(" and ");
  if (!objects.every(name => Object.hasOwn(parts, name)) || !objects.some(name => matchesTerm(context, parts[name]))) return false;
  if (hasAxis) return true;
  return source?.record_type === "field" && dimension === "length" && position >= 0 &&
    !Object.values(axes).some(forms => matchesTerm(context, forms)) &&
    quote.slice(0, position).search(quantities) < 0 &&
    new RegExp(`^\\s+(?:${axes[axis]})\\b`, "i").test(quote.slice(position + value.value_text.length));
}

export function verifiesMeasurement(measurement: MeasurementAnswer, quotes: Map<string, string>, sources?: Map<string, Citation>) {
  const { values, operation, unit, endpoint, label } = measurement;
  if (new Set(values.map(value => value.evidence_id)).size !== values.length) return false;
  if (operation !== "value" && operation !== "spread" && values.length < 2) return false;
  if (operation === "spread" && (values.length !== 1 || values[0].low === null || values[0].high === null || endpoint)) return false;
  if (["ratio", "difference", "overlap"].includes(operation) && values.length !== 2) return false;
  return values.every(value => {
    const quote = quotes.get(value.evidence_id);
    const source = sources?.get(value.evidence_id);
    if (!quote || (sources && !source) || units[value.unit][0] !== units[unit][0]) return false;
    if (value.context && !quote.includes(value.context)) return false;
    if (endpoint && value[endpoint] === null) return false;
    const text = source?.text ?? quote;
    const offset = text.indexOf(quote);
    if (offset < 0) return false;
    const match = Array.from(text.matchAll(quantities)).find(m => m[0].trim() === value.value_text &&
      m.index + m[0].length - value.value_text.length >= offset && m.index + m[0].length <= offset + quote.length);
    if (!match) return false;
    const [, rawLimit, first, last = first, rawUnit, suffix] = match;
    if (!new RegExp(`^(?:${units[value.unit][2]})$`, "i").test(rawUnit) || (rawLimit && suffix)) return false;
    if ((source || quote !== value.value_text) && !supportsLabel(label, units[unit][0], quote, value, source)) return false;
    const range = [Number(first.replace(/[,\s]/g, "")), Number(last.replace(/[,\s]/g, ""))];
    const limit = rawLimit?.toLowerCase() ?? "";
    return value.low === (upperLimits.has(limit) || suffix?.toLowerCase() === " or less" ? null : Math.min(...range))
      && value.high === (lowerLimits.has(limit) || suffix?.toLowerCase() === " or more" ? null : Math.max(...range));
  });
}

function convert(value: Reading, unit: Unit) {
  const factor = units[value.unit][1] / units[unit][1];
  return {
    low: value.low === null ? null : value.low * factor,
    high: value.high === null ? null : value.high * factor,
  };
}

const display = new Intl.NumberFormat("en-US", { maximumSignificantDigits: 4 });
function rangeText(low: number | null, high: number | null, unit: string) {
  const suffix = unit === "%" ? "%" : unit ? ` ${unit}` : "";
  if (low === null) return `Up to ${display.format(high!)}${suffix}`;
  if (high === null) return `At least ${display.format(low)}${suffix}`;
  const start = display.format(low);
  const end = display.format(high);
  return `${start === end ? start : `${start}–${end}`}${suffix}`;
}

export function measurementValue(value: Reading, unit: Unit, endpoint?: "low" | "high" | null) {
  const { low, high } = convert(value, unit);
  if (endpoint) {
    const estimate = endpoint === "low" ? low! : high!;
    return rangeText(estimate, estimate, unit);
  }
  if (high === null && low !== null && /^(?:>|more than\b|over\b)/i.test(value.value_text)) {
    return `More than ${rangeText(low, low, unit)}`;
  }
  if (low === null && high !== null && /^(?:<|less than\b|under\b)/i.test(value.value_text)) {
    return `Less than ${rangeText(high, high, unit)}`;
  }
  const estimate = /^(?:about|approximately|roughly|around|[~∼≈])/i.test(value.value_text) ? "About " : "";
  if (estimate && high === null && low !== null) return estimate + rangeText(low, low, unit) + " or more";
  if (estimate && low === null && high !== null) return estimate + rangeText(high, high, unit) + " or less";
  return estimate + rangeText(low, high, unit);
}

export function measurementSubject(context: string | null | undefined, name: string, sameTaxon: boolean) {
  if (context && Object.values(terms.stages).some(forms => new RegExp("^(?:" + forms + ")$", "i").test(context))) {
    return name + " (" + context.toLowerCase() + ")";
  }
  if (context && /^[A-Z][a-z]+ \([A-Z0-9 .-]+$/.test(context)) return `${context})`;
  const lateral = context?.match(/(?:^|, )([\w -]+), (left|right)(?:,|$)/i);
  if (!lateral) return context ?? name;
  const bone = `${lateral[2].toLowerCase()} ${lateral[1].toLowerCase()}`;
  return sameTaxon ? `the ${bone}` : `the ${bone} of ${name}`;
}

const comparativeWords: Record<string, readonly [string, string]> = {
  mass: ["heavier", "lighter"],
  length: ["longer", "shorter"],
  width: ["wider", "narrower"],
  depth: ["deeper", "shallower"],
  size: ["larger", "smaller"],
};

export function comparisonSummary(measurement: MeasurementAnswer, names: string[]) {
  const { operation, unit, label, lower_first: lowerFirst, endpoint } = measurement;
  if (operation === "value") return null;
  const values = measurement.values.map(value => {
    const range = convert(value, unit);
    return endpoint ? { low: range[endpoint], high: range[endpoint] } : range;
  });
  const [first, second] = values;
  if (operation === "spread") {
    const spread = first.high! - first.low!;
    return `The cited estimates span about ${rangeText(spread, spread, unit)}.`;
  }
  if (second && first.low === first.high && second.low === second.high && first.low === second.low) {
    return "The cited measurements are equal.";
  }
  if (operation === "overlap" && first.low !== null && first.high !== null && second.low !== null && second.high !== null) {
    const low = Math.max(first.low, second.low);
    const high = Math.min(first.high, second.high);
    return low <= high ? `The cited estimates overlap at ${rangeText(low, high, unit)}.` : "The cited estimates do not overlap.";
  }
  if (operation === "ratio") {
    const low = first.low !== null && second.high ? first.low / second.high : null;
    const high = first.high !== null && second.low ? first.high / second.low : null;
    if (low !== null || high !== null) {
      const factor = rangeText(low, high, "").toLowerCase();
      const estimate = low !== null && high !== null ? "about " : "";
      return `The cited ${label} for ${names[0]} is ${estimate}${factor} times the value for ${names[1]}.`;
    }
  }
  const winner = values.findIndex((value, index) => values.every((other, i) => i === index || (
    lowerFirst
      ? value.high !== null && other.low !== null && value.high < other.low
      : value.low !== null && other.high !== null && value.low > other.high
  )));
  if (winner < 0) return "The cited values overlap or give only a bound, so they don’t settle which was larger.";
  const other = values[winner === 0 ? 1 : 0];
  const chosen = values[winner];
  const adjectives = comparativeWords[label.split(" ").at(-1) ?? ""] ?? ["higher", "lower"];
  const word = adjectives[lowerFirst ? 1 : 0];
  const scales = label.startsWith("flank ") && label.endsWith("scale size")
    ? label.replace(/scale size$/, "scales") : null;
  if (operation === "difference") {
    const [higher, lower] = lowerFirst ? [other, chosen] : [chosen, other];
    if (higher.low !== null && lower.high !== null) {
      const minimum = higher.low - lower.high;
      const maximum = higher.high !== null && lower.low !== null ? higher.high - lower.low : null;
      const estimate = maximum === null ? "at least " + rangeText(minimum, minimum, unit)
        : "about " + rangeText(minimum, maximum, unit);
      if (scales) return `${names[winner]} had ${scales} that were ${estimate} ${word} in the cited samples.`;
      return `The cited values put ${names[winner]} ${estimate} ${word}.`;
    }
  }
  return scales ? `${names[winner]} had ${word} ${scales} in the cited samples.`
    : `The cited values put ${names[winner]} ${word}.`;
}

export function fossilAgeSummary(ages: { name: string; estimate: string }[]) {
  const ranges = ages.map(age => ({
    name: age.name,
    numbers: age.estimate.match(/\((\d+(?:\.\d+)?)–(\d+(?:\.\d+)?) Ma\)$/)?.slice(1).map(Number),
  }));
  const [first, second] = ranges;
  if (!first?.numbers || !second?.numbers) return null;
  const older = first.numbers[1] > second.numbers[0] ? first : second.numbers[1] > first.numbers[0] ? second : null;
  return older ? `${older.name} has the older recorded fossil interval.` : "Their recorded fossil ages overlap.";
}
