import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import MethodologyPage from "../../app/methodology/page";
import TaxonPage, {
  generateMetadata,
  generateStaticParams,
} from "../../app/taxa/[slug]/page";
import { listTaxa } from "../../lib/content/repository";

vi.mock("next/navigation", async (importOriginal) => {
  const original = await importOriginal<typeof import("next/navigation")>();
  return {
    ...original,
    useRouter: () => ({ push: vi.fn() }),
    notFound: vi.fn(() => {
      throw new Error("NOT_FOUND");
    }),
  };
});

describe("taxon route", () => {
  it("opens the flagship life illustration alongside the research record", async () => {
    render(
      await TaxonPage({
        params: Promise.resolve({ slug: "tyrannosaurus-rex" }),
      }),
    );

    expect(
      screen.getByRole("heading", { name: "Tyrannosaurus rex", level: 1 }),
    ).toBeVisible();
    expect(
      screen.getByRole("region", { name: "Tyrannosaurus rex" }),
    ).toBeVisible();
    const stage = within(screen.getByRole("figure"));
    expect(stage.getByLabelText("Tyrannosaurus rex 3D model")).toBeVisible();
    expect(stage.getByText(/deep skull and short arms/)).toBeVisible();
    expect(stage.queryByText(/Paleo Sphere|Grab3D/)).not.toBeInTheDocument();
    expect(stage.queryByRole("button", { name: "Mounted skeleton" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /body model/i })).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /reconstruction evidence/i }),
    ).toBeVisible();
  });

  it("offers the Triceratops illustration alongside the research dossier", async () => {
    render(await TaxonPage({ params: Promise.resolve({ slug: "triceratops-horridus" }) }));

    expect(screen.getByRole("heading", { name: "Triceratops horridus", level: 1 })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Mounted skeleton" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Triceratops horridus 3D model")).toBeVisible();
    expect(screen.getByRole("link", { name: /Farke.*Evidence of Combat/i })).toHaveAttribute(
      "href",
      "https://doi.org/10.1371/journal.pone.0004252",
    );
    expect(screen.queryByLabelText(/interactive reviewed reconstruction/i)).not.toBeInTheDocument();
  });

  it("renders the expanded Apatosaurus dossier with its sources", async () => {
    render(
      await TaxonPage({
        params: Promise.resolve({ slug: "apatosaurus-ajax" }),
      }),
    );

    expect(screen.getByRole("heading", { name: "Apatosaurus ajax", level: 1 })).toBeVisible();
    expect(screen.getByRole("complementary", { name: "Apatosaurus ajax research record" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Type specimen YPM 1860" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Open source: Apatosaurus ajax species catalog" })).toHaveAttribute(
      "href",
      expect.stringContaining("paleobiodb.org/data1.2/taxa/single.json?id="),
    );
  });

  it("prebuilds the active and archived research routes", () => {
    const params = generateStaticParams();

    expect(params.map(({ slug }) => slug)).toEqual(listTaxa({ includeArchived: true }).map(({ slug }) => slug));
    expect(params).toContainEqual({ slug: "tyrannosaurus-rex" });
    expect(params).toContainEqual({ slug: "velociraptor-mongoliensis" });
    expect(params).toContainEqual({ slug: "megalosaurus-bucklandii" });
  });

  it("rejects unknown slugs and describes published dossiers in metadata", async () => {
    await expect(
      TaxonPage({ params: Promise.resolve({ slug: "not-a-real-taxon" }) }),
    ).rejects.toThrow("NOT_FOUND");

    await expect(
      generateMetadata({ params: Promise.resolve({ slug: "apatosaurus-ajax" }) }),
    ).resolves.toMatchObject({
      title: "Apatosaurus ajax",
      description: "Evidence-backed scientific record for Apatosaurus ajax.",
    });
  });

  it("documents mesh limitations, corrections, and the temporary name", () => {
    render(<MethodologyPage />);

    expect(screen.getByText(/DinoWiki is a working name/i)).toBeVisible();
    expect(screen.getByText(/full-body illustration of the living animal/i)).toBeVisible();
    expect(screen.getByText(/anatomy has not been independently reviewed by a specialist/i)).toBeVisible();
    expect(screen.getByRole("heading", { name: /corrections remain visible/i })).toBeVisible();
  });
});
