import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { SpecimenViewer } from "../../components/specimen/SpecimenViewer";
import { makeValidTaxonRecord, trexResearchOnlyFixture } from "../fixtures/taxa";

const { createViewerRuntime } = vi.hoisted(() => ({
  createViewerRuntime: vi.fn(() => ({
    loadExterior: vi.fn().mockResolvedValue(undefined),
    loadEvidenceSkeleton: vi.fn().mockResolvedValue(undefined),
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

  it("offers an explicitly labeled fossil evidence model without implying a life reconstruction", async () => {
    const user = userEvent.setup();
    const taxon = structuredClone(trexResearchOnlyFixture);
    taxon.assets.evidenceSkeleton = {
      ...makeValidTaxonRecord().assets.exterior!,
      id: "field-museum-sue-full-cast",
    };
    render(<SpecimenViewer taxon={taxon} />);

    expect(screen.getByText(/reviewed life reconstruction is in production/i)).toBeVisible();
    expect(screen.getByText(/mounted fossil\/cast scan/i)).toBeVisible();
    expect(screen.getByRole("button", { name: /explore sue fossil evidence/i })).toBeVisible();
    expect(screen.queryByLabelText(/interactive reviewed reconstruction/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /explore sue fossil evidence/i }));
    await waitFor(() => expect(createViewerRuntime).toHaveBeenCalledOnce());
    expect(screen.getByLabelText(/interactive fossil evidence model/i)).toBeVisible();
    const runtime = createViewerRuntime.mock.results.at(-1)?.value;
    expect(runtime.loadEvidenceSkeleton).toHaveBeenCalledWith(
      "/specimens/tyrannosaurus-rex/exterior.glb",
    );
  });
});
