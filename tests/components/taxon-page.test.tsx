import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import MethodologyPage from "../../app/methodology/page";
import TaxonPage, {
  generateMetadata,
  generateStaticParams,
} from "../../app/taxa/[slug]/page";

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
  it("renders the flagship research record without pretending a model exists", async () => {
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
    expect(
      screen.getByText(/reviewed life reconstruction is in production/i),
    ).toBeVisible();
    expect(
      screen.getByRole("heading", { name: /reconstruction evidence/i }),
    ).toBeVisible();
  });

  it("renders an honest index-only route for taxa without research records", async () => {
    render(
      await TaxonPage({
        params: Promise.resolve({ slug: "apatosaurus-ajax" }),
      }),
    );

    expect(screen.getByRole("heading", { name: "Apatosaurus ajax", level: 1 })).toBeVisible();
    expect(screen.getByText("17 / 50")).toBeVisible();
    expect(screen.getByText(/research record pending/i)).toBeVisible();
    expect(screen.getByText(/no reviewed 3D reconstruction/i)).toBeVisible();
  });

  it("prebuilds a route for every indexed taxon", () => {
    const params = generateStaticParams();

    expect(params).toHaveLength(50);
    expect(params).toContainEqual({ slug: "tyrannosaurus-rex" });
    expect(params).toContainEqual({ slug: "velociraptor-mongoliensis" });
  });

  it("rejects unknown slugs and keeps index-only metadata bounded", async () => {
    await expect(
      TaxonPage({ params: Promise.resolve({ slug: "not-a-real-taxon" }) }),
    ).rejects.toThrow("NOT_FOUND");

    await expect(
      generateMetadata({ params: Promise.resolve({ slug: "apatosaurus-ajax" }) }),
    ).resolves.toMatchObject({
      title: "Apatosaurus ajax",
      description: expect.stringMatching(/scientific dossier.*reconstruction pending/i),
    });
  });

  it("documents mesh limitations, corrections, and the temporary name", () => {
    render(<MethodologyPage />);

    expect(screen.getByText(/DinoWiki is a working name/i)).toBeVisible();
    expect(screen.getByText(/generated mesh is a draft/i)).toBeVisible();
    expect(screen.getByRole("heading", { name: /corrections remain visible/i })).toBeVisible();
  });
});
