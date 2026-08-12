import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SpecimenViewer } from "../../components/specimen/SpecimenViewer";
import { makeValidTaxonRecord, trexResearchOnlyFixture } from "../fixtures/taxa";

const { createViewerRuntime } = vi.hoisted(() => ({
  createViewerRuntime: vi.fn(() => ({
    loadExterior: vi.fn().mockResolvedValue(undefined),
    setAutoRotate: vi.fn(),
    setVariant: vi.fn().mockResolvedValue(undefined),
    setSkeletonVisible: vi.fn().mockResolvedValue(undefined),
    resetCamera: vi.fn(),
    dispose: vi.fn(),
  })),
}));

vi.mock("../../components/specimen/viewer-runtime", () => ({
  createViewerRuntime,
}));

describe("SpecimenViewer", () => {
  it("explains that research exists while the reviewed model is pending", () => {
    render(<SpecimenViewer taxon={trexResearchOnlyFixture} />);

    expect(screen.getByRole("status")).toHaveTextContent(/research record available/i);
    expect(
      screen.getByText(/reviewed 3D reconstruction is in production/i),
    ).toBeVisible();
    expect(screen.getByText(/abstract placeholder visualization/i)).toBeVisible();
    expect(screen.queryByRole("button", { name: /skeleton/i })).not.toBeInTheDocument();
    expect(createViewerRuntime).not.toHaveBeenCalled();
  });

  it("only exposes controls backed by the reviewed manifest", () => {
    const taxon = makeValidTaxonRecord();
    render(<SpecimenViewer taxon={taxon} />);

    expect(screen.getByRole("button", { name: /reset view/i })).toBeVisible();
    expect(screen.getByRole("button", { name: /pause rotation/i })).toBeVisible();
    expect(screen.queryByRole("button", { name: /skeleton/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: /color variant/i })).not.toBeInTheDocument();
  });
});
