import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SpecimenViewer } from "../../components/specimen/SpecimenViewer";
import {
  makeAssetFile,
  makeValidTaxonRecord,
  reconstructionApprovalFixture,
  trexResearchOnlyFixture,
} from "../fixtures/taxa";
import type { TaxonRecord } from "../../lib/content/schemas";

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

const mintViews: NonNullable<TaxonRecord["assets"]["models"]> = [
  { ...makeAssetFile({ id: "mint-body", url: "/body.glb", attribution: "Mint body artist" }),
    kind: "Life illustration", coverage: "whole-body", license: "CC0 1.0", label: "Full-body T. rex", description: "A full-body illustration.",
    licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/", downloadUrl: "https://example.org/body.glb" },
  { ...makeAssetFile({ id: "mint-skeleton", url: "/skeleton.glb", attribution: "Mint skeleton artist" }),
    kind: "Skeleton illustration", coverage: "whole-body", license: "CC0 1.0", label: "Skeleton", description: "An illustrated skeleton.",
    licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/", downloadUrl: "https://example.org/skeleton.glb" },
];

describe("SpecimenViewer", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it("explains that research exists while the reviewed model is pending", () => {
    render(<SpecimenViewer taxon={trexResearchOnlyFixture} />);

    expect(screen.getByRole("status")).toHaveTextContent(/read the fossil evidence/i);
    expect(
      screen.getByRole("heading", { name: "3D reconstruction pending" }),
    ).toBeVisible();
    expect(screen.getByText(/fossil evidence and references in the research record/i)).toBeVisible();
    expect(screen.queryByRole("button", { name: /skeleton/i })).not.toBeInTheDocument();
    expect(createViewerRuntime).not.toHaveBeenCalled();
  });

  it("keeps a claimed reconstruction pending without publication approval", () => {
    render(<SpecimenViewer taxon={makeValidTaxonRecord()} />);

    expect(screen.getByRole("heading", { name: "3D reconstruction pending" })).toBeVisible();
    expect(createViewerRuntime).not.toHaveBeenCalled();
  });

  it("only exposes controls backed by the reviewed manifest", () => {
    const taxon = makeValidTaxonRecord();
    render(<SpecimenViewer taxon={taxon} approval={reconstructionApprovalFixture} />);

    expect(screen.getByRole("button", { name: /reset view/i })).toBeVisible();
    expect(screen.getByRole("button", { name: /pause rotation/i })).toBeVisible();
    expect(screen.queryByRole("button", { name: /skeleton/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: /color variant/i })).not.toBeInTheDocument();
  });

  it("ignores archived casts and fossil scans when the profile has no curated model", () => {
    const taxon = structuredClone(trexResearchOnlyFixture);
    taxon.assets.evidenceSkeleton = makeAssetFile({ id: "sample-mount" });
    taxon.assets.webModel = {
      ...makeAssetFile({ id: "fossil" }),
      kind: "Fossil scan",
      description: "A single bone.",
      licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
    };
    render(<SpecimenViewer taxon={taxon} />);

    expect(screen.queryByRole("figure")).not.toBeInTheDocument();
    expect(createViewerRuntime).not.toHaveBeenCalled();
  });

  it("switches between CC0 illustrations without a model credit line", async () => {
    const taxon = structuredClone(trexResearchOnlyFixture);
    taxon.assets.models = mintViews;
    render(<SpecimenViewer taxon={taxon} />);
    expect(screen.getByRole("button", { name: "Life illustration" })).toHaveAttribute("aria-pressed", "true");
    await waitFor(() => expect(createViewerRuntime.mock.results[0]?.value.loadExterior).toHaveBeenCalledWith("/body.glb", expect.anything()));
    expect(screen.getByRole("figure")).not.toHaveTextContent("Mint body artist");
    await userEvent.setup().click(screen.getByRole("button", { name: "Skeleton illustration" }));
    await waitFor(() => expect(createViewerRuntime.mock.results[0]?.value.loadExterior).toHaveBeenLastCalledWith("/skeleton.glb", expect.anything()));
    expect(screen.getByRole("figure")).toHaveTextContent("Skeleton illustration");
    expect(screen.getByRole("figure")).not.toHaveTextContent("Mint skeleton artist");
    expect(screen.getByRole("figure")).not.toHaveTextContent("Mint body artist");
  });

  it("loads the curated skin view without offering an archived cast", async () => {
    const taxon = structuredClone(trexResearchOnlyFixture);
    taxon.assets.evidenceSkeleton = makeAssetFile({ id: "museum", url: "/mount.glb" });
    taxon.assets.models = [{ ...mintViews[0], rotation: [0, 1, 0, 0], initialDirection: [1, 0, 0] }];
    render(<SpecimenViewer taxon={taxon} />);

    expect(screen.getByRole("figure")).toHaveTextContent("Life illustration");
    expect(screen.queryByRole("group", { name: "Specimen appearance" })).not.toBeInTheDocument();
    await waitFor(() => expect(createViewerRuntime.mock.results[0]?.value.loadExterior).toHaveBeenCalledWith(
      "/body.glb", expect.objectContaining({ rotation: [0, 1, 0, 0], initialDirection: [1, 0, 0] }),
    ));
    await userEvent.setup().click(screen.getByText("View angles"));
    expect(screen.getByRole("button", { name: "Resume rotation" })).toBeVisible();
  });
});
