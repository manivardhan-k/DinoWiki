// @vitest-environment node
import { createHash } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { fetchReviewedModel } from "../../components/specimen/viewer-runtime";

afterEach(() => { vi.unstubAllGlobals(); });

it("checks the actual download before the viewer parses a reviewed model", async () => {
  const digest = createHash("sha256").update("reviewed").digest("hex");
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce(new Response("reviewed"))
    .mockResolvedValueOnce(new Response("substituted")));
  const bytes = await fetchReviewedModel("/model.glb", digest);
  expect(new TextDecoder().decode(bytes)).toBe("reviewed");
  await expect(fetchReviewedModel("/model.glb", digest)).rejects.toThrow(/SHA-256 mismatch/);
});
