import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import HomePage from "../../app/page";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

it("offers search and links to all 50 records from the atlas home page", () => {
  render(<HomePage />);
  expect(screen.getByRole("heading", { name: "Explore the dinosaur atlas" })).toBeVisible();
  expect(screen.getByRole("button", { name: /search dinosaurs/i })).toBeVisible();
  expect(screen.getByRole("link", { name: "Browse dinosaurs" })).toHaveAttribute("href", "#dinosaur-index");
  const index = screen.getByRole("region", { name: "Dinosaurs A–Z" });
  expect(within(index).getAllByRole("listitem")).toHaveLength(50);
  expect(within(index).getByRole("link", { name: /Spinosaurus aegyptiacus/ })).toHaveAttribute("href", "/taxa/spinosaurus-aegyptiacus");
  expect(within(index).getByRole("link", { name: /Gallimimus bullatus/ })).toHaveAttribute("href", "/taxa/gallimimus-bullatus");
});

it("filters the directory by name and model availability, then clears both", async () => {
  const user = userEvent.setup();
  render(<HomePage />);
  const index = within(screen.getByRole("region", { name: "Dinosaurs A–Z" }));
  await user.type(index.getByRole("searchbox", { name: "Filter by name" }), "Gallimimus");
  expect(index.getAllByRole("listitem")).toHaveLength(1);
  await user.click(index.getByRole("checkbox", { name: "With 3D models" }));
  expect(index.getAllByRole("listitem")).toHaveLength(1);
  await user.click(index.getByRole("button", { name: "Clear filters" }));
  expect(index.getAllByRole("listitem")).toHaveLength(50);
});
