import type { CharacterPageRecord } from "@dnd/character";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { routeConfig } from "../../../router.tsx";
import { characterRecord, presetPageRecords, stateRecord } from "../../../test/records.ts";

const GRAPPLE: CharacterPageRecord = {
  slug: "grapple",
  title: "Grapple",
  hidden: false,
  preset: false,
  blocks: [],
};

/** The presets after the first six, which every reorder here leaves in place. */
const LATER = presetPageRecords().slice(6);

/** Play state with a creature summoned, so the nav lists the Companions page. */
const accompanied = () => {
  const record = stateRecord();
  const wolf = { id: "a", creature: { name: "Wolf", source: "MM" } };
  const summons = [{ ...wolf, hitPoints: { current: 11, maximum: 11 } }];
  return { ...record, state: { ...record.state, summons } };
};
const LATER_SLUGS = LATER.map((page) => page.slug);
const LATER_TITLES = LATER.map((page) => page.title);

/**
 * A fake of the pages routes: a `PUT` stores the list, marking a page preset by its slug,
 * and restoring resets the presets to seeded order in the slots presets hold.
 */
function stubServer(initial: CharacterPageRecord[], state = accompanied()) {
  let stored = initial;
  const puts: unknown[] = [];
  const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url === "/api/characters/abc") return json(characterRecord("abc", "Vex"));
    if (url === "/api/characters/abc/state") return json(state);
    if (url === "/api/characters/abc/pages" && init?.method === "PUT") {
      const body = JSON.parse(String(init.body)) as Omit<CharacterPageRecord, "preset">[];
      puts.push(body);
      const presets = new Set(presetPageRecords().map((page) => page.slug));
      stored = body.map((page) => ({ ...page, preset: presets.has(page.slug) }));
      return json(stored);
    }
    if (url === "/api/characters/abc/pages") return json(stored);
    if (url === "/api/characters/abc/pages/restore-defaults") {
      const seeded = presetPageRecords();
      let next = 0;
      stored = stored.map((page) => (page.preset ? (seeded[next++] as CharacterPageRecord) : page));
      return json(stored);
    }
    return new Response(JSON.stringify({ error: `nothing at ${url}` }), { status: 404 });
  });
  vi.stubGlobal("fetch", fetchMock);
  return { puts, stored: () => stored };
}

async function renderManaging(path = "/characters/abc/p/stats") {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter(routeConfig, { initialEntries: [path] });
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByText("Manage pages", { selector: "button span" }));
  await screen.findByText("Manage pages", { selector: "h2" });
  return router;
}

/** Scoped to the open dialog: a role query on `screen` walks the whole sheet behind it. */
const dialog = () => {
  const open = document.querySelector<HTMLElement>("dialog[open]");
  if (!open) throw new Error("no dialog is open");
  return within(open);
};

const navTitles = () =>
  Array.from(
    document.querySelectorAll("nav[aria-label='Character pages'] a"),
    (link) => link.textContent,
  );

const status = () => document.querySelector("dialog p[aria-live='polite']");

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("ManagePages", () => {
  it("opens from a button that declares it opens a dialog", async () => {
    stubServer(presetPageRecords());
    await renderManaging();

    expect(screen.getByRole("button", { name: "Manage pages" })).toHaveAttribute(
      "aria-haspopup",
      "dialog",
    );
  });

  it("returns focus to the Manage button when closed with ×", async () => {
    stubServer(presetPageRecords());
    await renderManaging();

    fireEvent.click(dialog().getByRole("button", { name: "Close" }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Manage pages" })).toHaveFocus();
    });
    expect(
      screen.queryByRole("heading", { level: 2, name: "Manage pages" }),
    ).not.toBeInTheDocument();
  });

  it("moves a page, persists the order and announces where it went", async () => {
    const server = stubServer(presetPageRecords());
    await renderManaging();

    fireEvent.click(dialog().getByRole("button", { name: "Move Stats down" }));

    await waitFor(() =>
      expect(navTitles()).toEqual([
        "Combat",
        "Stats",
        "Companions",
        "Spells",
        "Inventory",
        "Features",
        ...LATER_TITLES,
      ]),
    );
    expect(status()).toHaveTextContent("Stats moved to position 2 of 10.");
    await waitFor(() =>
      expect(server.stored().map((page) => page.slug)).toEqual([
        "combat",
        "stats",
        "companions",
        "spells",
        "inventory",
        "features",
        ...LATER_SLUGS,
      ]),
    );
    expect(server.puts[0]).toEqual(server.stored().map(({ preset: _preset, ...page }) => page));
  });

  it("builds a second press on the first, before either renders or returns", async () => {
    const server = stubServer(presetPageRecords());
    await renderManaging();

    const down = dialog().getByRole("button", { name: "Move Stats down" });
    act(() => {
      down.click();
      down.click();
    });

    await waitFor(() => expect(server.puts).toHaveLength(2));
    expect(server.stored().map((page) => page.slug)).toEqual([
      "combat",
      "companions",
      "stats",
      "spells",
      "inventory",
      "features",
      ...LATER_SLUGS,
    ]);
    expect(navTitles()).toEqual([
      "Combat",
      "Companions",
      "Stats",
      "Spells",
      "Inventory",
      "Features",
      ...LATER_TITLES,
    ]);
  });

  it("refuses a move past either end, keeping the button focusable", async () => {
    const server = stubServer(presetPageRecords());
    await renderManaging();

    const up = dialog().getByRole("button", { name: "Move Stats up" });
    expect(up).toHaveAttribute("aria-disabled", "true");
    expect(up).toBeEnabled();
    fireEvent.click(up);
    fireEvent.click(dialog().getByRole("button", { name: "Move Notes down" }));

    expect(server.puts).toHaveLength(0);
  });

  it("hides a page from the nav, and a hidden page is still reachable by URL", async () => {
    stubServer(presetPageRecords());
    const router = await renderManaging();

    fireEvent.click(dialog().getByRole("button", { name: "Hide Spells" }));

    await waitFor(() =>
      expect(navTitles()).toEqual([
        "Stats",
        "Combat",
        "Companions",
        "Inventory",
        "Features",
        ...LATER_TITLES,
      ]),
    );
    expect(status()).toHaveTextContent("Spells hidden.");
    // `act` flushes the render the navigation starts. The page is a `section` labelled with its
    // title, found by selector because a role query computes accessibility for the whole sheet,
    // which cost the Windows runner more than the 1 s default wait.
    await act(() => router.navigate("/characters/abc/p/spells"));
    await waitFor(() =>
      expect(document.querySelector("section[aria-label='Spells']")).toBeInTheDocument(),
    );
  });

  it("shows a hidden page again", async () => {
    const [stats, combat, companions, spells, ...rest] = presetPageRecords();
    stubServer([
      stats as CharacterPageRecord,
      combat as CharacterPageRecord,
      companions as CharacterPageRecord,
      { ...(spells as CharacterPageRecord), hidden: true },
      ...rest,
    ]);
    await renderManaging();

    fireEvent.click(dialog().getByRole("button", { name: "Show Spells" }));

    await waitFor(() =>
      expect(navTitles()).toEqual([
        "Stats",
        "Combat",
        "Companions",
        "Spells",
        "Inventory",
        "Features",
        ...LATER_TITLES,
      ]),
    );
    expect(status()).toHaveTextContent("Spells shown.");
  });

  it("moves, renames and hides the Companions page as it does any preset", async () => {
    const server = stubServer(presetPageRecords());
    await renderManaging();

    fireEvent.click(dialog().getByRole("button", { name: "Move Companions up" }));
    await waitFor(() => expect(navTitles().slice(0, 3)).toEqual(["Stats", "Companions", "Combat"]));
    const field = dialog().getByRole("textbox", { name: "Rename Companions" });
    fireEvent.change(field, { target: { value: "Pets" } });
    fireEvent.blur(field);
    await waitFor(() => expect(navTitles().slice(0, 3)).toEqual(["Stats", "Pets", "Combat"]));
    fireEvent.click(await dialog().findByRole("button", { name: "Hide Pets" }));

    await waitFor(() => expect(navTitles().slice(0, 2)).toEqual(["Stats", "Combat"]));
    expect(server.stored()[1]).toMatchObject({ slug: "companions", title: "Pets", hidden: true });
  });

  it("moves off the page it hides, onto the first page still visible", async () => {
    stubServer(presetPageRecords());
    const router = await renderManaging("/characters/abc/p/stats");

    fireEvent.click(dialog().getByRole("button", { name: "Hide Stats" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/characters/abc/p/combat"));
  });

  it("refuses to hide the last visible page", async () => {
    const [stats, ...rest] = presetPageRecords();
    const server = stubServer([
      stats as CharacterPageRecord,
      ...rest.map((page) => ({ ...page, hidden: true })),
    ]);
    await renderManaging();

    const hide = dialog().getByRole("button", { name: "Hide Stats" });
    expect(hide).toHaveAttribute("aria-disabled", "true");
    expect(hide).toHaveAccessibleDescription(
      "The last page the sidebar lists cannot be hidden or deleted.",
    );
    fireEvent.click(hide);

    expect(server.puts).toHaveLength(0);
    expect(navTitles()).toEqual(["Stats"]);
  });

  it.each(["Hide", "Delete"])(
    "refuses to %s the last listed page while an empty Companions page is all else shown",
    async (action) => {
      const [stats, ...rest] = presetPageRecords();
      const server = stubServer(
        [
          stats as CharacterPageRecord,
          ...rest.map((page) => ({ ...page, hidden: page.slug !== "companions" })),
        ],
        stateRecord(),
      );
      await renderManaging();

      const button = dialog().getByRole("button", { name: `${action} Stats` });
      expect(button).toHaveAttribute("aria-disabled", "true");
      fireEvent.click(button);

      expect(server.puts).toHaveLength(0);
      expect(navTitles()).toEqual(["Stats"]);
    },
  );

  it.each(["Hide", "Delete"])(
    "lands past an empty Companions page on a %s of the page it is on",
    async (action) => {
      const [stats, combat, companions, ...rest] = presetPageRecords() as CharacterPageRecord[];
      stubServer([stats, companions, combat, ...rest] as CharacterPageRecord[], stateRecord());
      const router = await renderManaging();

      fireEvent.click(dialog().getByRole("button", { name: `${action} Stats` }));

      await waitFor(() => expect(router.state.location.pathname).toBe("/characters/abc/p/combat"));
    },
  );

  it("creates a page under a fresh slug behind the dialog, its title focused for renaming", async () => {
    const server = stubServer([...presetPageRecords(), { ...GRAPPLE, slug: "new-page" }]);
    const router = await renderManaging();

    fireEvent.click(dialog().getByRole("button", { name: "New page" }));

    await waitFor(() => expect(server.puts).toHaveLength(1));
    expect(server.stored().at(-1)).toEqual({
      slug: "new-page-2",
      title: "New page",
      hidden: false,
      preset: false,
      blocks: [],
    });
    expect(router.state.location.pathname).toBe("/characters/abc/p/new-page-2");
    expect(router.state.location.search).toBe("");
    expect(screen.getByRole("heading", { level: 2, name: "Manage pages" })).toBeInTheDocument();
    expect(status()).toHaveTextContent("New page added.");
    const created = dialog().getByRole("textbox", { name: "Rename New page" });
    await waitFor(() => expect(created).toHaveFocus());
    expect(created.closest("[data-page]")).toHaveAttribute("data-page", "new-page-2");
  });

  it("undoes a page's creation, leaving it for the first visible page", async () => {
    const server = stubServer(presetPageRecords());
    const router = await renderManaging();

    fireEvent.click(dialog().getByRole("button", { name: "New page" }));
    await waitFor(() => expect(server.puts).toHaveLength(1));
    fireEvent.click(dialog().getByRole("button", { name: "Undo page change" }));

    await waitFor(() => expect(server.puts).toHaveLength(2));
    expect(server.stored().map((page) => page.slug)).not.toContain("new-page");
    expect(router.state.location.pathname).toBe("/characters/abc/p/stats");
  });

  it("renames a page the user wrote in its row, keeping its slug", async () => {
    const server = stubServer([GRAPPLE, ...presetPageRecords()]);
    await renderManaging();

    const field = dialog().getByRole("textbox", { name: "Rename Grapple" });
    fireEvent.change(field, { target: { value: "Shove" } });
    fireEvent.blur(field);

    await waitFor(() => expect(server.puts).toHaveLength(1));
    expect(server.stored()[0]).toMatchObject({ slug: "grapple", title: "Shove" });
    expect(await dialog().findByRole("textbox", { name: "Rename Shove" })).toHaveValue("Shove");
  });

  it("renames a preset in its row, and restoring the defaults puts its title back", async () => {
    const server = stubServer(presetPageRecords());
    await renderManaging();

    const field = dialog().getByRole("textbox", { name: "Rename Stats" });
    fireEvent.change(field, { target: { value: "Numbers" } });
    fireEvent.blur(field);
    await waitFor(() =>
      expect(server.stored()[0]).toMatchObject({ slug: "stats", title: "Numbers" }),
    );

    fireEvent.click(dialog().getByRole("button", { name: "Restore defaults" }));
    await waitFor(() =>
      expect(server.stored()[0]).toMatchObject({ slug: "stats", title: "Stats" }),
    );
    expect(await dialog().findByRole("textbox", { name: "Rename Stats" })).toHaveValue("Stats");
  });

  it("deletes a page the user wrote, and leaves the page it was on", async () => {
    const server = stubServer([GRAPPLE, ...presetPageRecords()]);
    const router = await renderManaging("/characters/abc/p/grapple");

    fireEvent.click(dialog().getByRole("button", { name: "Delete Grapple" }));

    await waitFor(() => expect(server.puts).toHaveLength(1));
    expect(server.stored().map((page) => page.slug)).not.toContain("grapple");
    expect(status()).toHaveTextContent("Grapple deleted.");
    expect(router.state.location.pathname).toBe("/characters/abc/p/stats");
  });

  it("deletes a preset as it deletes any page, and an undo writes it back in place", async () => {
    const server = stubServer(presetPageRecords());
    const router = await renderManaging("/characters/abc/p/stats");

    fireEvent.click(dialog().getByRole("button", { name: "Delete Stats" }));

    await waitFor(() => expect(server.puts).toHaveLength(1));
    expect(server.stored().map((page) => page.slug)).not.toContain("stats");
    expect(status()).toHaveTextContent("Stats deleted.");
    expect(router.state.location.pathname).toBe("/characters/abc/p/combat");
    await waitFor(() => expect(navTitles()).not.toContain("Stats"));

    fireEvent.click(dialog().getByRole("button", { name: "Undo page change" }));
    await waitFor(() => expect(server.puts).toHaveLength(2));
    expect(server.puts[1]).toEqual(presetPageRecords().map(({ preset: _, ...page }) => page));
  });

  it("refuses to delete the last visible page", async () => {
    const [stats, ...rest] = presetPageRecords();
    const server = stubServer([
      stats as CharacterPageRecord,
      ...rest.map((page) => ({ ...page, hidden: true })),
    ]);
    await renderManaging();

    const remove = dialog().getByRole("button", { name: "Delete Stats" });
    expect(remove).toHaveAttribute("aria-disabled", "true");
    expect(remove).toHaveAccessibleDescription(
      "The last page the sidebar lists cannot be hidden or deleted.",
    );
    fireEvent.click(remove);

    expect(server.puts).toHaveLength(0);
  });

  it("undoes a delete, writing back the list before it", async () => {
    const server = stubServer([GRAPPLE, ...presetPageRecords()]);
    await renderManaging();
    const undo = dialog().getByRole("button", { name: "Undo page change" });
    expect(undo).toHaveAttribute("aria-disabled", "true");

    fireEvent.click(dialog().getByRole("button", { name: "Delete Grapple" }));
    await waitFor(() => expect(server.puts).toHaveLength(1));
    fireEvent.click(undo);

    await waitFor(() => expect(server.puts).toHaveLength(2));
    expect(server.stored().map((page) => page.slug)[0]).toBe("grapple");
    expect(status()).toHaveTextContent("Undid the last page change.");
    expect(undo).toHaveAttribute("aria-disabled", "true");
  });

  it("restores the presets' seeded order and visibility, leaving a written page alone", async () => {
    const [stats, combat, companions, spells, inventory, features] =
      presetPageRecords() as CharacterPageRecord[];
    const server = stubServer([
      GRAPPLE,
      { ...(features as CharacterPageRecord), hidden: true },
      { ...(companions as CharacterPageRecord), title: "Pets", hidden: true },
      stats as CharacterPageRecord,
      combat as CharacterPageRecord,
      spells as CharacterPageRecord,
      inventory as CharacterPageRecord,
    ]);
    await renderManaging();

    fireEvent.click(dialog().getByRole("button", { name: "Restore defaults" }));

    await waitFor(() =>
      expect(navTitles()).toEqual([
        "Grapple",
        "Stats",
        "Combat",
        "Companions",
        "Spells",
        "Inventory",
        "Features",
      ]),
    );
    expect(server.stored()[0]).toEqual(GRAPPLE);
    expect(status()).toHaveTextContent("Default pages restored.");
  });

  it("undoes a restore, writing back the list before it", async () => {
    const before = [GRAPPLE, ...presetPageRecords().reverse()];
    const server = stubServer(before);
    await renderManaging();

    fireEvent.click(dialog().getByRole("button", { name: "Restore defaults" }));
    await waitFor(() => expect(status()).toHaveTextContent("Default pages restored."));
    fireEvent.click(dialog().getByRole("button", { name: "Undo page change" }));

    await waitFor(() => expect(server.puts).toHaveLength(1));
    expect(server.puts[0]).toEqual(before.map(({ preset: _, ...page }) => page));
  });
});
