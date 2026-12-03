import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { presetPageRecords, stateRecord } from "../test/records.ts";
import { stubFetchByUrl } from "../test/stubFetch.ts";
import { CharacterRedirect } from "./CharacterRedirect.tsx";

function renderRedirect() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter(
    [
      { path: "/characters/:id", element: <CharacterRedirect /> },
      { path: "/characters/:id/p/:slug", element: <p>landed</p> },
    ],
    { initialEntries: ["/characters/abc"] },
  );
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("CharacterRedirect", () => {
  it("lands on the first page that is not hidden", async () => {
    const [stats, ...rest] = presetPageRecords();
    stubFetchByUrl({ "/api/characters/abc/pages": [{ ...stats, hidden: true }, ...rest] });
    const router = renderRedirect();

    await screen.findByText("landed");
    expect(router.state.location.pathname).toBe("/characters/abc/p/combat");
  });

  it.each([
    ["no creature, past the empty Companions page", [], "stats"],
    [
      "a creature summoned, on the Companions page",
      [
        {
          id: "a",
          creature: { name: "Wolf", source: "MM" },
          hitPoints: { current: 11, maximum: 11 },
        },
      ],
      "companions",
    ],
  ])("lands a character with %s", async (_, summons, slug) => {
    const pages = presetPageRecords();
    const companions = pages.filter((page) => page.slug === "companions");
    const record = stateRecord();
    stubFetchByUrl({
      "/api/characters/abc/pages": [
        ...companions,
        ...pages.filter((page) => page.slug !== "companions"),
      ],
      "/api/characters/abc/state": { ...record, state: { ...record.state, summons } },
    });
    const router = renderRedirect();

    await screen.findByText("landed");
    expect(router.state.location.pathname).toBe(`/characters/abc/p/${slug}`);
  });

  it.each([
    ["hidden", presetPageRecords().map((page) => ({ ...page, hidden: true }))],
    ["deleted", []],
  ])("points a character whose every page is %s at Manage pages", async (_, pages) => {
    stubFetchByUrl({ "/api/characters/abc/pages": pages });
    renderRedirect();

    await screen.findByRole("heading", { level: 1, name: "No pages to show" });
    expect(screen.getByText(/Manage pages, in the sidebar/)).toBeInTheDocument();
  });
});
