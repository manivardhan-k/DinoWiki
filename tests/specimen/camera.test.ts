import { describe, expect, it } from "vitest";
import { fitDistanceForSphere } from "../../lib/specimen/camera";

describe("specimen camera fitting", () => {
  it("moves farther away for a narrow canvas so long specimens remain visible", () => {
    const squareDistance = fitDistanceForSphere(6, 35, 1);
    const narrowDistance = fitDistanceForSphere(6, 35, 0.6);

    expect(narrowDistance).toBeGreaterThan(squareDistance);
  });

  it("rejects degenerate model bounds", () => {
    expect(() => fitDistanceForSphere(0, 35, 1)).toThrow(/positive sphere/i);
  });
});
