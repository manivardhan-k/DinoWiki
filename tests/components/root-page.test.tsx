import { beforeEach, expect, it, vi } from "vitest";
import HomePage from "../../app/page";

const { redirect } = vi.hoisted(() => ({ redirect: vi.fn() }));

vi.mock("next/navigation", () => ({ redirect }));

beforeEach(() => redirect.mockClear());

it("opens on the flagship taxon", () => {
  HomePage();
  expect(redirect).toHaveBeenCalledWith("/taxa/tyrannosaurus-rex");
});
