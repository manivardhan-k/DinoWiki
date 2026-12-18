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

const mintViews: NonNullable<TaxonRecord["assets"]["mintModels"]> = [
  { ...makeAssetFile({ id: "mint-body", url: "/body.glb", attribution: "Mint body artist" }),
    kind: "Life illustration", label: "Full-body T. rex", description: "A full-body illustration.",
    licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/", downloadUrl: "https://example.org/body.glb" },
  { ...makeAssetFile({ id: "mint-skeleton", url: "/skeleton.glb", attribution: "Mint skeleton artist" }),
    kind: "Skeleton illustration", label: "Skeleton", description: "An illustrated skeleton.",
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

  it("opens the mounted skeleton immediately when it is the only available model", async () => {
    const taxon = structuredClone(trexResearchOnlyFixture);
    taxon.assets.evidenceSkeleton = {
      ...makeAssetFile({
        id: "sample-mount",
        url: "/specimens/tyrannosaurus-rex/mount.glb",
        sha256: "b".repeat(64),
      }),
      specimenName: "Example",
      rotation: [0, 1, 0, 0],
      initialDirection: [1, 0, 0],
    };
    render(<SpecimenViewer taxon={taxon} />);

    expect(screen.getByRole("figure")).toHaveClass("atlas-model");
    expect(screen.getByLabelText("Tyrannosaurus rex 3D model")).toBeVisible();
    expect(screen.getByRole("link", { name: "Model source" })).toHaveAttribute("href", taxon.assets.evidenceSkeleton.sourceUrl);
    expect(screen.queryByRole("button", { name: "Life illustration" })).not.toBeInTheDocument();
    await waitFor(() => expect(createViewerRuntime.mock.results[0]?.value.loadExterior).toHaveBeenCalledWith(
      "/specimens/tyrannosaurus-rex/mount.glb",
      expect.objectContaining({ rotation: [0, 1, 0, 0], initialDirection: [1, 0, 0] }),
    ));
    await userEvent.setup().click(screen.getByText("View angles"));
    expect(screen.getByRole("button", { name: "Resume rotation" })).toBeVisible();
  });

  it("starts with the life illustration and switches to the skeletal illustration and its attribution", async () => {
    const taxon = structuredClone(trexResearchOnlyFixture);
    taxon.assets.mintModels = mintViews;
    render(<SpecimenViewer taxon={taxon} />);
    expect(screen.getByRole("button", { name: "Life illustration" })).toHaveAttribute("aria-pressed", "true");
    await waitFor(() => expect(createViewerRuntime.mock.results[0]?.value.loadExterior).toHaveBeenCalledWith("/body.glb", expect.anything()));
    expect(screen.getByRole("figure")).toHaveTextContent("Mint body artist");
    await userEvent.setup().click(screen.getByRole("button", { name: "Skeleton illustration" }));
    await waitFor(() => expect(createViewerRuntime.mock.results[0]?.value.loadExterior).toHaveBeenLastCalledWith("/skeleton.glb", expect.anything()));
    expect(screen.getByRole("figure")).toHaveTextContent("Skeleton illustration");
    expect(screen.getByRole("figure")).toHaveTextContent("Mint skeleton artist");
    expect(screen.getByRole("figure")).not.toHaveTextContent("Mint body artist");
  });

  it("keeps the preferred life illustration and the museum skeleton selectable", async () => {
    const taxon = structuredClone(trexResearchOnlyFixture);
    taxon.assets.illustrativeLife = makeAssetFile({ id: "preferred-body", url: "/preferred.glb", attribution: "Preferred model" });
    taxon.assets.evidenceSkeleton = makeAssetFile({ id: "museum", url: "/mount.glb", attribution: "Museum scan" });
    taxon.assets.mintModels = [mintViews[0]];
    render(<SpecimenViewer taxon={taxon} />);
    const user = userEvent.setup();
    const bones = screen.getByRole("button", { name: "Mounted skeleton" });
    expect(screen.getAllByRole("button", { name: "Life illustration" })).toHaveLength(1);
    expect(screen.getByRole("figure")).toHaveTextContent("Preferred model");
    await user.click(bones);
    expect(bones).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("figure")).toHaveTextContent("Museum scan");
  });
});
