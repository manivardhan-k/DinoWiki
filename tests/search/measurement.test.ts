import { expect, it } from "vitest";
import { comparisonSummary, measurementValue, requestedMeasurementUnit, verifiesMeasurement, type MeasurementAnswer } from "../../lib/discovery/measurement";

it("retains an approximate bound without stacking qualifiers", () => {
  const lower = { evidence_id: "a", value_text: "About 10 m or more", unit: "m", low: 10, high: null } as const;
  expect(measurementValue(lower, "m")).toBe("About 10 m or more");
  const upper = { ...lower, value_text: "Approximately 10 m or less", low: null, high: 10 };
  expect(measurementValue(upper, "cm")).toBe("About 1,000 cm or less");
});

it("checks the requested centimeters and the cited skull dimension before conversion", () => {
  const unit = requestedMeasurementUnit("How many centimetres long was the actually preserved skull?");
  expect(unit).toBe("cm");
  expect(requestedMeasurementUnit("How many centuries long was it?")).toBeUndefined();
  const source = { text: "Length of preserved skull: Approximately 0.65 m", title: "Length of preserved skull", record_type: "field" };
  const reading = { evidence_id: "a", value_text: "Approximately 0.65 m", unit: "m", low: 0.65, high: 0.65 } as const;
  const response: MeasurementAnswer = { label: "skull length", operation: "value", unit: "cm", lower_first: false, values: [reading] };
  const quotes = new Map([["a", source.text]]);
  const sources = new Map([["a", source]]);
  expect(verifiesMeasurement(response, quotes, sources)).toBe(true);
  expect(verifiesMeasurement({ ...response, label: "skull width" }, quotes, sources)).toBe(false);
  expect(verifiesMeasurement({ ...response, label: "body length" }, quotes, sources)).toBe(false);
  expect(measurementValue(reading, response.unit)).toMatch(/65 cm$/);
});

it("binds a field dimension written immediately after the original quantity", () => {
  const source = { text: "Preserved vertebra: About 1.6 m tall", title: "Preserved vertebra", record_type: "field" };
  const answer: MeasurementAnswer = { label: "vertebra height", operation: "value", unit: "cm",
    lower_first: false, values: [{ evidence_id: "a", value_text: "About 1.6 m", unit: "m", low: 1.6, high: 1.6 }] };
  const check = (label: string, evidence = source) => verifiesMeasurement(
    { ...answer, label }, new Map([["a", evidence.text]]), new Map([["a", evidence]]),
  );
  expect(check("vertebra height")).toBe(true);
  expect(check("vertebra length")).toBe(false);
  expect(check("body height")).toBe(false);
  expect(check("vertebra height", { ...source, text: "Preserved vertebra: 1 m wide and About 1.6 m tall" })).toBe(false);
});

it.each([
  ["3–4 mm", "4 mm", 4], [">100 mm", "100 mm", 100], ["up to about 15 mm", "15 mm", 15],
  ["125 mm", "25 mm", 25], ["8 mm or more", "8 mm", 8], ["6.3 mm", "3 mm", 3],
] as const)("rejects a clipped reading from %s even if the quote was also clipped", (sourceValue, clipped, number) => {
  const answer: MeasurementAnswer = {
    label: "femur length", operation: "value", unit: "mm", lower_first: false,
    values: [{ evidence_id: "a", value_text: clipped, unit: "mm", low: number, high: number }],
  };
  const source = { text: "Femur length: " + sourceValue, title: "Femur length", record_type: "field" };
  const sources = new Map([["a", source]]);
  expect(verifiesMeasurement(answer, new Map([["a", source.text]]), sources)).toBe(false);
  expect(verifiesMeasurement(answer, new Map([["a", clipped]]), sources)).toBe(false);
});

it("checks that the specimen measurement actually supports the label and stage", () => {
  const quote = "Specimen A — Femoral length 0.56 m.";
  const answer: MeasurementAnswer = {
    label: "femur length", operation: "value", unit: "cm", lower_first: false,
    values: [{ evidence_id: "a", value_text: "0.56 m", unit: "m", low: 0.56, high: 0.56 }],
  };
  const quotes = new Map([["a", quote]]);
  expect(verifiesMeasurement(answer, quotes)).toBe(true);
  for (const label of ["skull width", "skull length", "femur width", "body length", "hatchling femur length", "egg mass"]) {
    expect(verifiesMeasurement({ ...answer, label }, quotes)).toBe(false);
  }
  quotes.set("a", "Newly hatched specimen — Femoral length 0.56 m.");
  expect(verifiesMeasurement({ ...answer, label: "hatchling femur length" }, quotes)).toBe(true);
});

it("preserves open and approximate bounds from the source", () => {
  for (const [sourceValue, low, high] of [["up to about 7 m", null, 7], ["9 m or more", 9, null]] as const) {
    const answer: MeasurementAnswer = {
      label: "body length", operation: "value", unit: "m", lower_first: false,
      values: [{ evidence_id: "a", value_text: sourceValue, unit: "m", low, high }],
    };
    expect(verifiesMeasurement(answer, new Map([["a", "Body length " + sourceValue]]))).toBe(true);
  }
});

it("computes a range from both verified estimates and changes when a source number changes", () => {
  const answer: MeasurementAnswer = { label: "body length", operation: "difference", unit: "m", lower_first: false, values: [
    { evidence_id: "a", value_text: "900–1,100 cm", unit: "cm", low: 900, high: 1100 },
    { evidence_id: "b", value_text: "6 m", unit: "m", low: 6, high: 6 },
  ] };
  const quotes = new Map([["a", "Body length 900–1,100 cm."], ["b", "Body length 6 m."]]);
  expect(verifiesMeasurement(answer, quotes)).toBe(true);
  expect(measurementValue(answer.values[0], "m")).toBe("9–11 m");
  expect(comparisonSummary(answer, ["Animal A", "Animal B"])).toContain("3–5 m longer");

  const changed = { ...answer, values: [answer.values[0],
    { ...answer.values[1], value_text: "10 m", low: 10, high: 10 }] };
  expect(verifiesMeasurement(changed, quotes)).toBe(false);
  quotes.set("b", "Body length 10 m.");
  expect(verifiesMeasurement(changed, quotes)).toBe(true);
  expect(comparisonSummary(changed, ["Animal A", "Animal B"])).toContain("overlap");
});

it("reports the shared part of two model ranges and preserves the estimates for both specimens", () => {
  const answer: MeasurementAnswer = { label: "body mass", operation: "overlap", unit: "t", lower_first: false,
    values: [{ evidence_id: "a", value_text: "4–6 t", unit: "t", low: 4, high: 6 },
      { evidence_id: "b", value_text: "5,000–7,000 kg", unit: "kg", low: 5000, high: 7000 }] };
  expect(verifiesMeasurement(answer, new Map([["a", "4–6 t"], ["b", "5,000–7,000 kg"]]))).toBe(true);
  expect(comparisonSummary(answer, ["Specimen A", "Specimen B"])).toContain("overlap at 5–6 t");
});

it("keeps an open bound when converting a cited value and computing a difference", () => {
  const scale = { evidence_id: "a", value_text: ">50 mm", unit: "mm" as const, low: 50, high: null };
  const baseline = { evidence_id: "b", value_text: "2–5 mm", unit: "mm" as const, low: 2, high: 5 };
  const answer: MeasurementAnswer = {
    label: "scale size", operation: "difference", unit: "cm", lower_first: false, values: [scale, baseline],
  };
  expect(measurementValue(scale, "cm")).toBe("More than 5 cm");
  expect(comparisonSummary(answer, ["Fossil A", "Fossil B"])).toContain("at least 4.5 cm larger");
});
