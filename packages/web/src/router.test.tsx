import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, type RouteObject, RouterProvider } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { routeConfig } from "./router.tsx";
import { characterRecord, presetPageRecords } from "./test/records.ts";
import { stubFetchByUrl } from "./test/stubFetch.ts";

function lazyRoutes(routes: RouteObject[]): (() => Promise<unknown>)[] {
  return routes.flatMap((route) => [
    ...(typeof route.lazy === "function" ? [route.lazy] : []),
    ...lazyRoutes(route.children ?? []),
  ]);
}

/** A page's section by its label: `findByRole("region")` walks the whole accessibility tree on every DOM change. */
const pageElement = (title: string) => document.querySelector(`section[aria-label="${title}"]`);
const pageShown = (title: string) => waitFor(() => expect(pageElement(title)).not.toBeNull());

/** The presets the nav lists for Vex: every one but Companions, since Vex has no creature. */
const LISTED = presetPageRecords().filter((page) => page.slug !== "companions").length;

function renderAt(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter(routeConfig, { initialEntries: [path] });
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

describe("routing", () => {
  // A lazy route's first import is slow on CI and would spend the 1 s `findBy*` default.
  beforeAll(async () => {
    await Promise.all(lazyRoutes(routeConfig).map((lazy) => lazy()));
  });

  beforeEach(() => {
    stubFetchByUrl({
      "/api/characters": [],
      "/api/characters/abc": characterRecord("abc", "Vex"),
      "/api/characters/abc/pages": presetPageRecords(),
      "/api/characters/abc/undo": [],
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders the character list at /characters", () => {
    renderAt("/characters");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Characters");
  });

  it("renders the home dashboard at the root", async () => {
    renderAt("/");
    expect(
      await within(screen.getByRole("main")).findByRole("heading", {
        level: 1,
        name: "Welcome to Local D&D",
      }),
    ).toBeInTheDocument();
  });

  it("renders the advanced search at /search", () => {
    renderAt("/search?q=fire");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Search");
    expect(screen.getByRole("searchbox", { name: "Search the compendium" })).toHaveValue("fire");
  });

  it("redirects a character to its first visible page", async () => {
    const router = renderAt("/characters/abc");
    await waitFor(() => expect(router.state.location.pathname).toBe("/characters/abc/p/stats"));
    await pageShown("Stats");
    expect(screen.getByRole("region", { name: "Stats" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/characters/abc/p/stats");
  });

  it("lists a character's pages in the nav, with the current one marked", async () => {
    renderAt("/characters/abc/p/spells");
    await pageShown("Spells");

    const nav = screen.getByRole("navigation", { name: "Character pages" });
    expect(nav.querySelectorAll("a")).toHaveLength(LISTED);
    expect(screen.getByRole("link", { name: "Spells" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Stats" })).not.toHaveAttribute("aria-current");
  });

  it("prints every page the nav lists, in its order, and no hidden page", async () => {
    stubFetchByUrl({
      "/api/characters/abc": characterRecord("abc", "Vex"),
      "/api/characters/abc/pages": presetPageRecords().map((page) =>
        page.slug === "spells" ? { ...page, hidden: true } : page,
      ),
    });
    renderAt("/characters/abc/p/stats");
    await pageShown("Stats");

    const sheet = document.querySelector<HTMLElement>("[data-print-sheet]");
    expect(sheet).not.toBeNull();
    expect(sheet).not.toBeVisible();
    const titles = within(sheet as HTMLElement)
      .getAllByRole("heading", { level: 1, hidden: true })
      .map((heading) => heading.textContent);
    const nav = screen.getByRole("navigation", { name: "Character pages" });
    expect(titles).toEqual([...nav.querySelectorAll("a")].map((link) => link.textContent));
    expect(titles).not.toContain("Spells");
  });

  it("shows the character's header above every page and prints it once, ahead of them", async () => {
    const router = renderAt("/characters/abc/p/stats");
    await screen.findByText("Vex", { selector: "h1" });
    await pageShown("Stats");

    const sheet = document.querySelector<HTMLElement>("[data-print-sheet]") as HTMLElement;
    const titles = within(sheet)
      .getAllByText("Vex", { ignore: "[aria-hidden]" })
      .filter((node) => !node.closest("section"));
    expect(titles).toHaveLength(1);
    expect(sheet.firstElementChild).toHaveTextContent("Vex");
    expect(sheet.firstElementChild).toHaveTextContent("Half-Elf Warlock 1 • Charlatan");

    await router.navigate("/characters/abc/p/spells");
    await pageShown("Spells");
    expect(screen.getAllByRole("heading", { level: 1, name: "Vex" })).toHaveLength(1);
  });

  it("opens Character settings from the header's gear, outside the pages the nav lists", async () => {
    const router = renderAt("/characters/abc/p/stats");
    await pageShown("Stats");
    expect(screen.queryByRole("button", { name: "Character menu" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("link", { name: "Character settings" }));

    await screen.findByRole("heading", { level: 2, name: "Character settings" });
    expect(router.state.location.pathname).toBe("/characters/abc/settings");
    expect(screen.getByRole("link", { name: "Character settings" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    const nav = screen.getByRole("navigation", { name: "Character pages" });
    expect(nav.querySelectorAll("a")).toHaveLength(LISTED);
    expect(within(nav).queryByRole("link", { name: /settings/i })).not.toBeInTheDocument();
  });

  it("docks the undo history beside the sheet, and returns focus to its button on close", async () => {
    renderAt("/characters/abc/p/stats");
    await pageShown("Stats");
    const toggle = screen.getByRole("button", { name: "Undo Changes" });

    fireEvent.click(toggle);
    const dock = screen.getByRole("complementary", { name: "Side panel" });
    expect(toggle).toHaveAttribute("aria-controls", dock.id);
    expect(within(dock).getByRole("heading", { name: "Undo Changes" })).toHaveFocus();

    fireEvent.click(within(dock).getByRole("button", { name: "Close side panel" }));
    expect(screen.queryByRole("complementary", { name: "Side panel" })).toBeNull();
    expect(toggle).toHaveFocus();
  });

  it("prints why the pages could not load", async () => {
    stubFetchByUrl({ "/api/characters/abc": characterRecord("abc", "Vex") });
    renderAt("/characters/abc/p/stats");
    await screen.findByRole("alert");

    const sheet = document.querySelector<HTMLElement>("[data-print-sheet]");
    const alerts = within(sheet as HTMLElement)
      .getAllByRole("alert", { hidden: true })
      .map((alert) => alert.textContent);
    expect(alerts).toContain("nothing at /api/characters/abc/pages");
  });

  it("shows the not-found state for a slug that names no page", async () => {
    renderAt("/characters/abc/p/nonsense");
    await screen.findByText("Page not found", { selector: "h1" });
    expect(screen.getByRole("navigation", { name: "Character pages" })).toBeInTheDocument();
  });

  it("treats a creation step's own address as unknown, since the flow keeps one URL", async () => {
    renderAt("/characters/new/class");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Page not found" }),
    ).toBeInTheDocument();
  });

  it("renders the Settings page with its section rail and no character header", async () => {
    renderAt("/settings");

    const nav = screen.getByRole("navigation", { name: "Settings sections" });
    expect(within(nav).getByRole("link", { name: "Display" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("region", { name: "Display" })).toContainElement(
      screen.getByRole("group", { name: "Theme" }),
    );
    expect(screen.queryByRole("navigation", { name: "Character pages" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /settings/i })).toHaveAttribute("aria-current", "page");
  });

  it("opens /homebrew on Items, with the sidebar marking it", async () => {
    const router = renderAt("/homebrew");
    await waitFor(() => expect(router.state.location.pathname).toBe("/homebrew/items"));
    await screen.findByRole("region", { name: "Items" });

    const nav = screen.getByRole("navigation", { name: "Homebrew kinds" });
    expect(
      within(nav)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual([
      "Backgrounds",
      "Classes",
      "Deities",
      "Feats",
      "Items",
      "Monsters",
      "Optional features",
      "Races",
      "Skills",
      "Spells",
      "Subclasses",
      "Subraces",
    ]);
    expect(nav.closest("aside")).not.toHaveTextContent("Recently deleted");
    expect(within(nav).getByRole("link", { name: "Items" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.queryByRole("region", { name: "Spells" })).not.toBeInTheDocument();
  });

  it("switches kind from the sidebar, and opens Recently deleted at /homebrew/deleted from the top bar", async () => {
    const router = renderAt("/homebrew/items");
    const nav = await screen.findByRole("navigation", { name: "Homebrew kinds" });

    fireEvent.click(within(nav).getByRole("link", { name: "Spells" }));
    await screen.findByRole("region", { name: "Spells" });
    expect(router.state.location.pathname).toBe("/homebrew/spells");
    expect(screen.queryByRole("region", { name: "Items" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Homebrew/ }));
    fireEvent.click(screen.getByRole("link", { name: "Recently deleted" }));
    await screen.findByRole("region", { name: "Recently deleted" });
    expect(router.state.location.pathname).toBe("/homebrew/deleted");
  });

  it("shows no counts and no version in the Homebrew sidebar", async () => {
    renderAt("/homebrew/items");
    const nav = await screen.findByRole("navigation", { name: "Homebrew kinds" });

    expect(nav.closest("aside")).not.toHaveTextContent(/\d|v\d/);
  });

  it("lists only Display and Sources in Settings, and has no /settings/homebrew page", async () => {
    renderAt("/settings");
    const nav = await screen.findByRole("navigation", { name: "Settings sections" });
    expect(
      within(nav)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Display", "Sources"]);

    renderAt("/settings/homebrew");
    expect(await screen.findAllByText("Page not found", { selector: "h1" })).not.toHaveLength(0);
  });

  it("shows the not-found panel for a homebrew kind that does not exist", async () => {
    renderAt("/homebrew/dragons");
    await screen.findByText("Page not found", { selector: "h1" });
    expect(screen.getByRole("navigation", { name: "Homebrew kinds" })).toBeInTheDocument();
  });

  it("shows the not-found state for an address catalog detail used to have", async () => {
    renderAt("/catalog/spells/Fireball/PHB");
    await screen.findByText("Page not found", { selector: "h1" });
  });

  it("shows the not-found state for an unmatched route", async () => {
    renderAt("/this/goes/nowhere");
    await screen.findByText("Page not found", { selector: "h1" });
    expect(screen.getByRole("link", { name: "Back to your characters" })).toHaveAttribute(
      "href",
      "/characters",
    );
  });

  /**
   * Scrolls the sheet to 480, opens the character list, scrolls that to `listY`, clears the
   * query cache and goes back. `beforeSettle` runs as the returning sheet fetches its pages,
   * so it always lands before the queries settle.
   */
  async function returnToSheet(listY: number, beforeSettle = () => {}) {
    stubFetchByUrl({
      "/api/characters/abc": characterRecord("abc", "Vex"),
      "/api/characters/abc/pages": presetPageRecords(),
      "/api/characters": [],
    });
    const stubbed = fetch;
    let returning = false;
    vi.stubGlobal("fetch", (input: RequestInfo | URL) => {
      // The browser clamps the position to the short loading state the refetching sheet shows.
      if (returning && String(input).endsWith("/pages")) {
        scroll(0);
        beforeSettle();
      }
      return stubbed(input);
    });
    sessionStorage.clear();
    const pageShownAtScroll: boolean[] = [];
    const scrollTo = vi.fn((_x: number, y: number) => {
      pageShownAtScroll.push(pageElement("Stats") !== null);
      scroll(y);
    });
    vi.stubGlobal("scrollTo", scrollTo);
    const scroll = (y: number) => {
      vi.stubGlobal("scrollY", y);
      window.dispatchEvent(new Event("scroll"));
    };
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const router = createMemoryRouter(routeConfig, { initialEntries: ["/characters/abc/p/stats"] });
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    await pageShown("Stats");

    scroll(480);
    await router.navigate("/characters");
    await screen.findByText("Characters", { selector: "h1" });
    expect(scrollTo).toHaveBeenLastCalledWith(0, 0);
    scroll(listY);

    queryClient.clear();
    returning = true;
    await router.navigate(-1);
    await pageShown("Stats");
    // No signal marks the restore that never happens in the scroll-first test, so every test gives the restore this long to land or not.
    await new Promise((resolve) => setTimeout(resolve, 100));
    return { scrollTo, pageShownAtScroll };
  }

  it("puts the sheet back where the reader left it once its queries settle again", async () => {
    const { scrollTo, pageShownAtScroll } = await returnToSheet(0);
    expect(scrollTo).toHaveBeenLastCalledWith(0, 480);
    expect(pageShownAtScroll.at(-1)).toBe(true);
  });

  it("restores the sheet however far down the list the reader went", async () => {
    const { scrollTo } = await returnToSheet(900);
    expect(scrollTo).toHaveBeenLastCalledWith(0, 480);
  });

  it("leaves a reader who scrolls first where they scrolled to", async () => {
    const { scrollTo } = await returnToSheet(0, () => window.dispatchEvent(new Event("wheel")));
    expect(scrollTo).not.toHaveBeenCalledWith(0, 480);
  });

  it("wraps every route in one landmark layout", async () => {
    renderAt("/");
    expect(screen.getByRole("banner")).toBeInTheDocument();
    expect(screen.getByRole("main")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Skip to main content" })).toHaveAttribute(
      "href",
      "#main-content",
    );
  });
});
