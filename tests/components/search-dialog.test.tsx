import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SearchDialog } from "../../components/search/SearchDialog";
import { fixtureTaxa } from "../fixtures/taxa";
import { skinEvidence } from "../fixtures/discovery";
import { listTaxa } from "../../lib/content/repository";
import versions from "../../data/taxa/reader-facts-version.json";

const { mockRouterPush } = vi.hoisted(() => ({
  mockRouterPush: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockRouterPush }),
}));

function readerFixture(parts: unknown[], evidence: unknown[] = [], outcome = "insufficient") {
  return Response.json({
    version: "reader.v2", request_id: "r-1", versions: { atlas: versions.atlas, facts: null, literature: null },
    outcome, generation_used: false, parts, evidence,
  });
}

describe("SearchDialog", () => {
  beforeEach(() => {
    mockRouterPush.mockReset();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("posts one original evidence question without an older request on failure", async () => {
    const request = vi.fn(async () => new Response(null, { status: 404 }));
    vi.stubGlobal("fetch", request);
    const user = userEvent.setup();
    render(<SearchDialog taxa={listTaxa()} open onOpenChange={() => {}} />);
    const query = "Where was Dilophosaurus found, and what color were its crests?";
    await user.type(screen.getByRole("combobox"), query + "{Enter}");
    const result = await screen.findByRole("region", { name: "Dinosaur answers" });
    expect(result).toHaveTextContent(/Arizona/);
    expect(result).toHaveTextContent(/color were its crests/i);
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith(expect.stringMatching(/\/ask\/reader\/v2$/), expect.objectContaining({
      body: JSON.stringify({ query, request_id: "r-1" }),
    }));
  });

  it("sends one reader request per submission in Strict Mode, including a deliberate retry", async () => {
    const request = vi.fn(async () => new Response(null, { status: 503 }));
    vi.stubGlobal("fetch", request);
    const user = userEvent.setup();
    render(<SearchDialog taxa={listTaxa()} open onOpenChange={() => {}} />, { reactStrictMode: true });

    await user.type(screen.getByRole("combobox"), "How big was T. rex?");
    for (const attempt of [1, 2]) {
      await user.keyboard("{Enter}");
      await screen.findByText(/evidence service is unavailable/i);
      expect(request).toHaveBeenCalledTimes(attempt);
    }
  });

  it("shows identical sourced excerpts once without hiding a separate gap", async () => {
    const quote = { type: "quote", citation: { evidence_id: skinEvidence.id, field: "text", quote: skinEvidence.text } };
    const parts = ["Did Tyrannosaurus have scales", "What did its skin look like", "What color were its eyes"].map((span, i) => ({
      id: "p" + (i + 1), question_span: span, topic: i < 2 ? "skin" : "color", subjects: ["tyrannosaurus-rex"],
      status: i < 2 ? "answered" : "missing", gap_code: i < 2 ? null : "no_relevant_source", blocks: i < 2 ? [quote] : [],
    }));
    const request = vi.fn(async () => readerFixture(parts, [skinEvidence], "partial"));
    vi.stubGlobal("fetch", request);
    const user = userEvent.setup();
    render(<SearchDialog taxa={listTaxa()} open onOpenChange={() => {}} />);
    await user.type(screen.getByRole("combobox"),
      "Did Tyrannosaurus have scales? What did its skin look like? What color were its eyes?{Enter}");
    const result = await screen.findByRole("region", { name: "Dinosaur answers" });
    expect(result).toHaveTextContent(/couldn’t.*color were its eyes/i);
    expect(screen.getAllByText(skinEvidence.text)).toHaveLength(1);
    expect(result.querySelectorAll("a[href]")).toHaveLength(1);
    expect(request).toHaveBeenCalledTimes(2);
    expect(request).toHaveBeenLastCalledWith(expect.stringMatching(/\/research\/ask$/), expect.objectContaining({
      body: JSON.stringify({ query: "What color were its eyes", subject: "tyrannosaurus-rex" }),
    }));
  });

  it("keeps independently sourced parts and says which part lacks evidence", async () => {
    const spans = ["What did Diplodocus eat", "what color were its eggs"];
    const request = vi.fn(async () => readerFixture(spans.map((span, i) => ({
      id: "p" + (i + 1), question_span: span, topic: i === 0 ? "diet" : "color", subjects: ["diplodocus-carnegii"],
      status: "missing", gap_code: "no_relevant_source", blocks: [],
    }))));
    vi.stubGlobal("fetch", request);
    const user = userEvent.setup();
    render(<SearchDialog taxa={listTaxa()} open onOpenChange={() => {}} />);
    await user.type(screen.getByRole("combobox"), "What did Diplodocus eat, and what color were its eggs?{Enter}");
    const result = await screen.findByRole("region", { name: "Dinosaur answers" });
    expect(result).toHaveTextContent(/plant/i);
    expect(result).toHaveTextContent(/couldn’t.*what color were its eggs/i);
    expect(result.querySelector("a[href]")).toBeTruthy();
    expect(request).toHaveBeenCalledWith(expect.stringMatching(/\/ask\/reader\/v2$/), expect.objectContaining({
      body: JSON.stringify({ query: "What did Diplodocus eat, and what color were its eggs?", request_id: "r-1" }),
    }));
    expect(request).toHaveBeenCalledTimes(2);
    expect(request).toHaveBeenLastCalledWith(expect.stringMatching(/\/research\/ask$/), expect.objectContaining({
      body: JSON.stringify({ query: "what color were its eggs", subject: "diplodocus-carnegii" }),
    }));
  });

  it("keeps the fossil site if the other source is unavailable or belongs to a different animal", async () => {
    const user = userEvent.setup();
    const request = vi.fn().mockRejectedValueOnce(new TypeError("offline")).mockResolvedValueOnce(readerFixture([{
      id: "p1", topic: "skin", subjects: ["tyrannosaurus-rex"], status: "answered", gap_code: null,
      blocks: [{ type: "quote", citation: { evidence_id: skinEvidence.id, field: "text", quote: skinEvidence.text } }],
    }], [skinEvidence], "complete"));
    vi.stubGlobal("fetch", request);
    render(<SearchDialog taxa={listTaxa()} open onOpenChange={() => {}} />);
    const search = screen.getByRole("combobox");
    for (const failure of [/unavailable/i, /could not be verified/i]) {
      await user.clear(search);
      await user.type(search, "Where was Carnotaurus found and what did its skin look like?{Enter}");
      const result = await screen.findByRole("region", { name: "Dinosaur answers" });
      expect(result).toHaveTextContent(/Argentina/);
      expect(result).toHaveTextContent(failure);
      expect(result).not.toHaveTextContent(/Tyrannosaurus/);
      expect(result.querySelector("a[href*='/occs/single.json']")).toBeTruthy();
    }
  });

  it("shows a retry message when the requested paper is temporarily unavailable", async () => {
    const span = "What body mass did Otero's 2019 paper estimate for the Mussaurus hatchling in grams";
    const request = vi.fn(async () => readerFixture([{
      id: "p1", question_span: span, topic: "mass", subjects: ["mussaurus-patagonicus"],
      status: "unavailable", gap_code: "source_unavailable", blocks: [],
    }], [], "unavailable"));
    vi.stubGlobal("fetch", request);
    const user = userEvent.setup();
    render(<SearchDialog taxa={listTaxa()} open onOpenChange={() => {}} />);
    await user.type(screen.getByRole("combobox"), span + "?{Enter}");
    await screen.findByText("This source is temporarily unavailable. Please try again.");
    const result = screen.getByRole("region", { name: "Dinosaur answers" });
    expect(result).toHaveAttribute("data-outcome", "unavailable");
    expect(result).not.toHaveTextContent(/couldn’t find a source|don’t give a verified measurement/);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("shows the locally sourced diet and retry message when reader facts are unavailable", async () => {
    // Diet alone resolves in the browser. A second question exercises the reader.
    const diet = "What did Diplodocus eat";
    const skin = "Did Tyrannosaurus have scales";
    const request = vi.fn(async () => readerFixture([{
      id: "p1", question_span: diet, topic: "diet", subjects: ["diplodocus-carnegii"],
      status: "unavailable", gap_code: "index_unavailable", blocks: [],
    }, {
      id: "p2", question_span: skin, topic: "skin", subjects: ["tyrannosaurus-rex"],
      status: "answered", gap_code: null,
      blocks: [{ type: "quote", citation: { evidence_id: skinEvidence.id, field: "text", quote: skinEvidence.text } }],
    }], [skinEvidence], "partial"));
    vi.stubGlobal("fetch", request);
    const user = userEvent.setup();
    render(<SearchDialog taxa={listTaxa()} open onOpenChange={() => {}} />);
    await user.type(screen.getByRole("combobox"), diet + "? " + skin + "?{Enter}");
    await screen.findByText("The local evidence service is temporarily unavailable. Please try again.");
    expect(screen.getByText(skinEvidence.text)).toBeVisible();
    const result = screen.getByRole("region", { name: "Dinosaur answers" });
    expect(result).toHaveTextContent(/plant/i);
    expect(result.querySelector("a[href]")).toBeTruthy();
  });

  it("handles two local facts in a single submission without the service", async () => {
    const request = vi.fn();
    vi.stubGlobal("fetch", request);
    const user = userEvent.setup();
    render(<SearchDialog taxa={listTaxa()} open onOpenChange={() => {}} />);
    await user.type(screen.getByRole("combobox"), "When did Stegosaurus live and where was it found?{Enter}");
    const result = await screen.findByRole("region", { name: "Dinosaur answers" });
    expect(result).toHaveTextContent(/Jurassic/);
    expect(result).toHaveTextContent(/United States/);
    expect(request).not.toHaveBeenCalled();
  });

  it("announces reconstruction availability and supports keyboard selection", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    render(
      <SearchDialog
        taxa={fixtureTaxa}
        open
        onOpenChange={onOpenChange}
      />,
    );

    const search = screen.getByRole("combobox", { name: /search dinosaurs/i });
    await user.type(search, "Apatosaurus");

    const option = screen.getByRole("option", {
      name: /Apatosaurus ajax.*species profile/i,
    });
    expect(option).toBeVisible();
    expect(search).toHaveAttribute("aria-activedescendant", option.id);

    await user.keyboard("{Enter}");

    expect(mockRouterPush).toHaveBeenCalledWith("/taxa/apatosaurus-ajax");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("shows model availability on a name result regardless of scientific publication status", async () => {
    const taxa = fixtureTaxa.map((taxon) => ({ ...taxon, hasModel: taxon.slug === "apatosaurus-ajax" }));
    render(<SearchDialog taxa={taxa} open onOpenChange={() => {}} />);
    await userEvent.setup().type(screen.getByRole("combobox"), "Apatosaurus");
    const option = screen.getByRole("option", { name: /Apatosaurus ajax.*3D model available/i });
    expect(option).not.toHaveTextContent(/pending/i);
  });

  it("opens a two-word scientific name prefix on Enter", async () => {
    const user = userEvent.setup();
    render(<SearchDialog taxa={fixtureTaxa} open onOpenChange={() => {}} />);
    await user.type(screen.getByRole("combobox"), "velo mong{Enter}");
    expect(mockRouterPush).toHaveBeenCalledWith("/taxa/velociraptor-mongoliensis");
  });

  it("moves through results with arrow keys", async () => {
    const user = userEvent.setup();
    render(
      <SearchDialog taxa={fixtureTaxa} open onOpenChange={() => {}} />,
    );

    const search = screen.getByRole("combobox", { name: /search dinosaurs/i });
    await user.type(search, "a");
    const options = screen.getAllByRole("option");
    expect(options.length).toBeGreaterThan(1);

    await user.keyboard("{ArrowDown}");

    expect(search).toHaveAttribute("aria-activedescendant", options[1].id);
  });

  it("closes on Escape and renders a useful empty state", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    const request = vi.fn(async () => readerFixture([{
      id: "p1", question_span: "definitely not a dinosaur", topic: "other", subjects: [],
      status: "missing", gap_code: "no_relevant_source", blocks: [],
    }]));
    vi.stubGlobal("fetch", request);
    render(
      <SearchDialog
        taxa={fixtureTaxa}
        open
        onOpenChange={onOpenChange}
      />,
    );

    const search = screen.getByRole("combobox", { name: /search dinosaurs/i });
    await user.type(search, "definitely not a dinosaur");

    await user.keyboard("{Enter}");
    expect(await screen.findByText(/couldn’t find a source/i)).toBeVisible();
    expect(request).toHaveBeenCalledWith(expect.stringMatching(/\/ask\/reader\/v2$/), expect.objectContaining({
      body: JSON.stringify({ query: "definitely not a dinosaur", request_id: "r-1" }),
    }));
    await user.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("asks before researching a name and links the resulting local page", async () => {
    const request = vi.fn(async (_url: string, init?: RequestInit) => init?.method === "POST"
      ? Response.json({ status: "saved", slug: "irritator-challengeri" })
      : Response.json([]));
    vi.stubGlobal("fetch", request);
    const user = userEvent.setup();
    render(<SearchDialog taxa={listTaxa()} open onOpenChange={() => {}} />);
    const input = screen.getByRole("combobox");
    await user.type(input, "irritator challengeri{Enter}");
    await user.click(await screen.findByRole("button", { name: "Not now" }));
    expect(request.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(0);
    await user.clear(input);
    await user.type(input, "Irritator challengeri{Enter}");
    await user.click(await screen.findByRole("button", { name: "Research dinosaur" }));
    expect(await screen.findByRole("link", { name: /View Irritator challengeri/ })).toHaveAttribute("href", "/research/irritator-challengeri");
    const writes = request.mock.calls.filter(([, init]) => init?.method === "POST");
    expect(writes).toHaveLength(1);
    expect(writes[0][0]).toMatch(/\/research\/pages$/);
    expect(JSON.parse(String(writes[0][1]?.body))).toEqual({ name: "Irritator challengeri", confirmed: true });
  });

  it("replaces a local gap with one public source and never automatically creates a page", async () => {
    const span = "What did Irritator eat";
    const request = vi.fn(async (url: string) => url.endsWith("/research/ask")
      ? Response.json({ status: "answered", cached: false, page: null, can_create: true,
        evidence: { subject: "Irritator", accessed: "2026-12-31", body: "carnivorous", kind: "Diet",
          source: "Natural History Museum, London", url: "https://www.nhm.ac.uk/discover/dino-directory/irritator.html",
          credit: "Dino Directory" } })
      : readerFixture([{ id: "p1", question_span: span, topic: "diet", subjects: [],
        status: "missing", gap_code: "no_relevant_source", blocks: [] }]));
    vi.stubGlobal("fetch", request);
    render(<SearchDialog taxa={listTaxa()} open onOpenChange={() => {}} />, { reactStrictMode: true });
    await userEvent.setup().type(screen.getByRole("combobox"), span + "?{Enter}");
    expect(await screen.findByText(/carnivorous/)).toBeVisible();
    expect(screen.getByRole("link", { name: /Natural History Museum/ })).toHaveAttribute("href",
      "https://www.nhm.ac.uk/discover/dino-directory/irritator.html");
    expect(screen.queryByText(/couldn’t find a source/)).toBeNull();
    expect(request.mock.calls.map(([url]) => new URL(url).pathname)).toEqual(["/ask/reader/v2", "/research/ask"]);
  });

  it("does not render the dialog when closed", () => {
    render(
      <SearchDialog taxa={fixtureTaxa} open={false} onOpenChange={() => {}} />,
    );

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
