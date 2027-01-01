import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import HomePage from "../../app/page";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

it("offers search and links to all 50 records from the atlas home page", () => {
  render(<HomePage />);
  expect(screen.getByRole("heading", { name: "The Dinosaur Collection" })).toBeVisible();
  expect(within(screen.getByRole("banner")).getByRole("button", { name: "Ask DinoWiki" })).toBeVisible();
  expect(within(screen.getByRole("search")).getByRole("button", { name: "Ask DinoWiki" })).toBeVisible();
  const index = screen.getByRole("region", { name: "The Dinosaur Collection" });
  expect(within(index).getAllByRole("listitem")).toHaveLength(50);
  expect(within(index).getByRole("link", { name: /Spinosaurus aegyptiacus/ })).toHaveAttribute("href", "/taxa/spinosaurus-aegyptiacus");
  expect(within(index).getByRole("link", { name: /Gallimimus bullatus/ })).toHaveAttribute("href", "/taxa/gallimimus-bullatus");
});

it("filters the directory by name and model availability, then clears both", async () => {
  const user = userEvent.setup();
  render(<HomePage />);
  const index = within(screen.getByRole("region", { name: "The Dinosaur Collection" }));
  await user.type(index.getByRole("searchbox", { name: "Search by name or ask a question" }), "Coelophysis");
  expect(index.getAllByRole("listitem")).toHaveLength(1);
  await user.click(index.getByRole("checkbox", { name: "With 3D model" }));
  expect(index.queryAllByRole("listitem")).toHaveLength(0);
  expect(index.getByText("No matching species")).toBeVisible();
  await user.click(index.getByRole("button", { name: "Clear filters" }));
  expect(index.getAllByRole("listitem")).toHaveLength(50);
});
