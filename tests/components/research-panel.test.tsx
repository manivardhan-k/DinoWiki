import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ResearchPanel } from "../../components/research/ResearchPanel";
import { getReferences, getTaxon } from "../../lib/content/repository";

function getTyrannosaurusResearch() {
  const taxon = getTaxon("tyrannosaurus-rex");
  if (!taxon) throw new Error("Expected the committed Tyrannosaurus rex record");
  return { taxon, references: getReferences(taxon.referenceIds) };
}

describe("ResearchPanel", () => {
  it("explains confidence and inference in visible text", () => {
    const { taxon, references } = getTyrannosaurusResearch();
    render(<ResearchPanel taxon={taxon} references={references} />);

    expect(screen.getAllByText("Medium confidence").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Biomechanical inference").length).toBeGreaterThan(0);
    expect(
      screen.getByRole("link", {
        name: /Cullen.*Theropod dinosaur facial reconstruction/i,
      }),
    ).toHaveAttribute("href", "https://doi.org/10.1126/science.abo7877");
  });

  it("does not describe plausible coloration as known", () => {
    const { taxon, references } = getTyrannosaurusResearch();
    render(<ResearchPanel taxon={taxon} references={references} />);

    expect(
      screen.getByText(/plausible palette; fossil pigment evidence is not available/i),
    ).toBeVisible();
    expect(screen.getByText("Low confidence")).toBeVisible();
  });

  it("renders the complete scientific record structure", () => {
    const { taxon, references } = getTyrannosaurusResearch();
    render(<ResearchPanel taxon={taxon} references={references} />);

    for (const section of [
      "Overview",
      "Key measurements",
      "Time and place",
      "Fossil basis",
      "Reconstruction evidence",
      "Discovery",
      "References",
      "Record details",
    ]) {
      expect(screen.getByRole("heading", { name: section })).toBeVisible();
    }
    expect(screen.getByText(/proposed uses such as rising from rest/i)).toBeVisible();
  });

  it("uses safe external links and DOI destinations for papers", () => {
    const { taxon, references } = getTyrannosaurusResearch();
    render(<ResearchPanel taxon={taxon} references={references} />);

    const paperLink = screen.getByRole("link", {
      name: /Hutchinson.*Computational Analysis/i,
    });
    expect(paperLink).toHaveAttribute(
      "href",
      "https://doi.org/10.1371/journal.pone.0026037",
    );
    expect(paperLink).toHaveAttribute("rel", "noreferrer");
  });
});
