import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SearchDialog } from "../../components/search/SearchDialog";
import { fixtureTaxa } from "../fixtures/taxa";

const { mockRouterPush } = vi.hoisted(() => ({
  mockRouterPush: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockRouterPush }),
}));

describe("SearchDialog", () => {
  beforeEach(() => {
    mockRouterPush.mockReset();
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
      name: /Apatosaurus ajax.*indexed.*reconstruction pending/i,
    });
    expect(option).toBeVisible();
    expect(search).toHaveAttribute("aria-activedescendant", option.id);

    await user.keyboard("{Enter}");

    expect(mockRouterPush).toHaveBeenCalledWith("/taxa/apatosaurus-ajax");
    expect(onOpenChange).toHaveBeenCalledWith(false);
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
    render(
      <SearchDialog
        taxa={fixtureTaxa}
        open
        onOpenChange={onOpenChange}
      />,
    );

    const search = screen.getByRole("combobox", { name: /search dinosaurs/i });
    await user.type(search, "definitely not a dinosaur");

    expect(screen.getByText(/no indexed taxa match/i)).toBeVisible();
    await user.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("does not render the dialog when closed", () => {
    render(
      <SearchDialog taxa={fixtureTaxa} open={false} onOpenChange={() => {}} />,
    );

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
