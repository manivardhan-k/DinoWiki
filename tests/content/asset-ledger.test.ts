import { describe, expect, it } from "vitest";
import { validateAssetLedger } from "../../lib/content/asset-ledger";

const publicMedia = {
  path: "public/home/example.webp",
  sha256: "a".repeat(64),
  sourceUrl: "https://example.org/source",
  sourceRecord: "fixture",
  license: "CC0 1.0",
  attribution: "Example creator",
  commercial: true,
  shareAlike: false,
  noncommercial: false,
  transformations: "No transformation documented.",
  status: "verified",
  evidence: ["Synthetic digest recorded."],
  visibility: "public",
};

const knownFiles = new Map([[publicMedia.path, publicMedia.sha256]]);

describe("export asset ledger", () => {
  it("accepts verified public media", () => {
    expect(validateAssetLedger({ assets: [publicMedia] }, knownFiles)).toEqual([]);
  });

  it.each([
    { status: "unverified" }, { status: "partially verified" }, { commercial: null },
    { license: "CC BY 4.0" }, { license: "CC BY-NC 4.0" }, { license: "CC BY-SA 4.0" }, { license: null },
    { noncommercial: true }, { shareAlike: true }, { visibility: "internal" },
    { attribution: null }, { sourceUrl: null }, { sha256: "b".repeat(64) },
  ])("rejects a policy or integrity violation %j", (changes) => {
    const issues = validateAssetLedger({ assets: [{ ...publicMedia, ...changes }] }, knownFiles);
    expect(issues.length).toBeGreaterThan(0);
  });

  it("rejects duplicate, missing and unlisted paths", () => {
    const files = new Map([["public/other.webp", publicMedia.sha256]]);
    expect(validateAssetLedger({ assets: [publicMedia, publicMedia] }, files)).toEqual(expect.arrayContaining([
      expect.stringMatching(/Duplicate ledger/), expect.stringMatching(/Missing ledger file/),
      expect.stringMatching(/Missing ledger entry/),
    ]));
  });
});
