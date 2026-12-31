import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SavedPage } from "../../components/research/SavedPage";

const pub = { source: "Skull anatomy", credit: "Schade et al. · 2023",
  accessed: "2026-12-31", url: "https://doi.org/10.26879/1242" };
const museum = { source: "Natural History Museum", credit: "Dino Directory",
  accessed: "2026-12-31", url: "https://www.nhm.ac.uk/discover/dino-directory/irritator.html" };
const saved = { name: "Irritator", slug: "irritator", created: "2026-12-30",
  facts: [
    { ...museum, subject: "Irritator", kind: "Group", body: "large theropod" },
    { ...museum, subject: "Irritator", kind: "Length", body: "About 6.5 m" },
    { ...museum, subject: "Irritator", kind: "Period", body: "Early Cretaceous" },
  ], studies: [],
};
const anatomy = { body: "The upper jaw preserves a row of conical teeth.", excerpt: true, references: [pub] };

describe("Saved research pages", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("renders only supported sections, with one entry for each source and no new research", async () => {
    const request = vi.fn(async () => Response.json({ ...saved, sections: {
      overview: [{ body: "A predator from Brazil.", excerpt: false, references: [museum, pub] }],
      anatomy: [anatomy], uncertainty: [{ body: "The shape of the back remains unknown.", excerpt: false, references: [museum] }],
    } }));
    vi.stubGlobal("fetch", request);
    const { container } = render(<SavedPage slug="irritator" />);
    await screen.findByRole("heading", { name: "Irritator" });
    expect(screen.getByRole("link", { name: "Evidence limits" })).toHaveAttribute("href", "#uncertainty");
    expect(screen.getByText(anatomy.body).tagName).toBe("Q");
    expect(screen.queryByRole("heading", { name: "Fossil basis" })).toBeNull();
    expect(container.querySelectorAll("#references li")).toHaveLength(2);
    expect(container.querySelectorAll("sup a")).toHaveLength(7);
    for (const link of container.querySelectorAll<HTMLAnchorElement>("a[href^='#']")) {
      expect(document.getElementById(link.hash.slice(1))).not.toBeNull();
    }
    expect(container.querySelector("canvas,model-viewer,img")).toBeNull();
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith(expect.stringMatching(/\/research\/pages\/irritator$/),
      expect.objectContaining({ method: "GET" }));
  });

  it("still opens older short records with no sections", async () => {
    vi.stubGlobal("fetch", async () => Response.json(saved));
    render(<SavedPage slug="irritator" />);
    await screen.findByText("About 6.5 m");
    expect(screen.queryByRole("heading", { name: "Anatomy" })).toBeNull();
  });

  it("rejects unsafe citations even inside a nested paragraph", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ ...saved, sections: { anatomy: [
      { ...anatomy, references: [{ ...pub, url: "https://not-paleobiodb.invalid/page" }] },
    ] } }));
    render(<SavedPage slug="irritator" />);
    await screen.findByText(/service is unavailable/);
    expect(screen.queryByText(anatomy.body)).toBeNull();
  });
});
