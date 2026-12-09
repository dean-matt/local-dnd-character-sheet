import {
  appliedFeatFieldsSchema,
  appliedRaceFieldsSchema,
  appliedSkillFieldsSchema,
  appliedSpellFieldsSchema,
} from "@dnd/catalog";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { EditorView } from "codemirror";
import { MemoryRouter, Outlet, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { charactersKey } from "../../hooks/characterKeys.ts";
import { useHomebrewNames } from "../../hooks/useHomebrewNames.ts";
import {
  BACKGROUND_STARTERS,
  CLASS_STARTERS,
  FEAT_STARTERS,
  ITEM_STARTERS,
  RACE_STARTERS,
} from "../../lib/homebrewStarters.ts";
import { characterRecord } from "../../test/records.ts";
import { ExportSelectionProvider } from "./ExportSelectionProvider.tsx";
import { HomebrewKindPage } from "./HomebrewKindPage.tsx";
import { RecentlyDeleted } from "./RecentlyDeleted.tsx";

const CREATED_AT = "2026-01-01T00:00:00.000Z";

const sunblade = {
  id: "i1",
  name: "Sunblade",
  edition: "one",
  type: "M",
  rarity: "rare",
  requiresAttunement: true,
  json: {
    name: "Sunblade",
    source: "HB",
    type: "M",
    rarity: "rare",
    reqAttune: true,
    weaponCategory: "martial",
    entries: ["A blade of radiance."],
  },
  createdAt: CREATED_AT,
};

const sailing = {
  id: "k1",
  name: "Sailing",
  edition: "one",
  json: { name: "Sailing", source: "HB", ability: "wis" },
  createdAt: CREATED_AT,
};

const ward = {
  name: "Coastal Ward",
  level: 2,
  school: "A",
  duration: [{ type: "instant" }],
  entries: ["Brine deals {@damage 2d6} cold damage."],
};

/** The answer to a skill's holders, or to a read or write of a class's or subclass's features: the list the stub holds, or the body echoed back. */
function sideRoute(
  url: string,
  method: string,
  lists: Record<string, unknown>,
  body: unknown,
  holders: Answer | undefined,
) {
  const refused = lists[`${method} ${url}`] as Answer | undefined;
  if (refused) return json(refused.status, refused.body);
  if (holders && /^\/api\/homebrew\/skills\/[^/]+\/holders$/.test(url)) {
    return json(holders.status, holders.body);
  }
  const catalog = /^\/api\/classes\?edition=(\w+)&limit=200$/.exec(url);
  if (catalog) return json(200, { items: lists[`catalog ${catalog[1]}`] ?? [] });
  if (url === "/api/search/feature-types") {
    if (lists["feature-types failed"]) return json(400, { error: "no" });
    return json(200, { featureTypes: lists["feature-types"] ?? [] });
  }
  const races = /^\/api\/races\?edition=(\w+)&limit=200$/.exec(url);
  if (races) return json(200, { items: lists[`races ${races[1]}`] ?? [] });
  if (!/^\/api\/homebrew\/(?:sub)?classes\/[^/]+\/(?:features|resources)$/.test(url)) {
    return undefined;
  }
  if (method === "GET") return json(200, lists[url] ?? []);
  return method === "PUT" ? json(200, JSON.parse(String(body))) : undefined;
}

type Answer = { status: number; body?: unknown };

/**
 * A fake API: a `GET` of a homebrew list or of `/characters` answers from `lists`, and any
 * other request under `/api/homebrew` takes the next answer in `writes`.
 */
function stubApi(lists: Record<string, unknown>, writes: Answer[] = [], holders?: Answer) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    const side = sideRoute(url, method, lists, init?.body, holders);
    if (side) return side;
    const match = /^\/api\/(?:homebrew\/([\w-]+)|(characters))$/.exec(url);
    const listed = match?.[1] ?? match?.[2];
    const empty = listed === "history" ? { reversible: [], deleted: [] } : [];
    if (method === "GET" && listed) return json(200, lists[listed] ?? empty);
    const answer = url.startsWith("/api/homebrew") ? writes.shift() : undefined;
    return answer ? json(answer.status, answer.body) : json(404, { error: `nothing at ${url}` });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const json = (status: number, body: unknown) =>
  new Response(status === 204 ? null : JSON.stringify(body), { status });

function renderPage(
  kind = "items",
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
) {
  client = queryClient;
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/homebrew/${kind}`]}>
        <Routes>
          <Route path="/homebrew/deleted" element={<RecentlyDeleted />} />
          <Route path="/homebrew/:kind" element={<HomebrewKindPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return client;
}

const writesOf = (fetchMock: ReturnType<typeof stubApi>, beside?: "features" | "resources") =>
  fetchMock.mock.calls
    .filter(
      ([url, init]) =>
        String(url).startsWith("/api/homebrew") &&
        init?.method &&
        (beside
          ? String(url).endsWith(`/${beside}`)
          : !/\/(features|resources)$/.test(String(url))),
    )
    .map(([url, init]) => ({
      url: String(url),
      method: init?.method,
      body: init?.body && JSON.parse(String(init.body)),
    }));

const spells = () => screen.getByRole("region", { name: "Spells" });
const items = () => screen.getByRole("region", { name: "Items" });
/**
 * The topmost open dialog by tag, the editor over a row's detail: `getByRole("dialog")` walks the
 * whole page's accessibility tree on every helper call.
 */
const editor = () => {
  const open = [...document.querySelectorAll<HTMLElement>("dialog[open]")].at(-1);
  if (!open) throw new Error("no dialog is open");
  return open;
};
/** Opens a row's detail from its name, then the editor from Edit in the detail's footer. */
async function editRow(region: HTMLElement, name: string) {
  fireEvent.click(await within(region).findByRole("button", { name }));
  fireEvent.click(within(region).getByRole("button", { name: `Edit ${name}` }));
}
const FIELD_SELECTOR = {
  textbox: '[role="textbox"], textarea, input:not([type]), input[type="text"]',
  combobox: '[role="combobox"], select',
  checkbox: '[role="checkbox"], input[type="checkbox"]',
  spinbutton: '[role="spinbutton"], input[type="number"]',
};
/** By label and tag rather than `getByRole`, which computes the name of every element of that role in the form. */
const field = (role: keyof typeof FIELD_SELECTOR, name: string) =>
  within(editor()).getByLabelText(name, { selector: FIELD_SELECTOR[role] });
const click = (name: string) => {
  const button = within(editor()).getByRole("button", { name });
  fireEvent.click(button);
  return button;
};
const mode = (name: "Step by step" | "JSON" | "Preview") =>
  fireEvent.click(within(editor()).getByRole("tab", { name }));
/** Goes to the step holding the section `name`, a step being titled by its sections. */
const stepTo = (name: string) =>
  fireEvent.click(
    within(within(editor()).getByRole("navigation", { name: "Steps" })).getByRole("button", {
      name: new RegExp(`(^| & )${name}( & |$)`),
    }),
  );
const pick = (name: string, option: string) => {
  fireEvent.click(field("combobox", name));
  fireEvent.click(screen.getByRole("option", { name: option }));
};
/** The CodeMirror view behind a JSON editor, which jsdom cannot type into. */
const jsonView = (name: string) => {
  const view = EditorView.findFromDOM(field("textbox", name));
  if (!view) throw new Error(`no editor for ${name}`);
  return view;
};
const jsonText = (name: string) => jsonView(name).state.doc.toString();
const typeJson = (name: string, text: string) => {
  const view = jsonView(name);
  act(() => view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } }));
};

/** Waits out the read of a stored class's features, which the editor opens after. */
const loaded = () =>
  waitFor(() => expect(within(editor()).queryByText(/Loading the class/)).toBeNull());

let client: QueryClient;
/** Waits out the requests a picker made, which its button gives no sign of. */
const settled = () => waitFor(() => expect(client.isFetching()).toBe(0));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Homebrew kind page", () => {
  describe.each([
    ["loading", "Loading homebrew items…", () => new Promise<Response>(() => {})],
    ["error", "down", async () => json(500, { error: "down" })],
  ])("while the list is %s", (_, text, answer) => {
    it("lines its message up with Import, inside the export column and not in print", async () => {
      vi.stubGlobal("fetch", vi.fn(answer));
      render(
        <QueryClientProvider
          client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
        >
          <MemoryRouter initialEntries={["/homebrew/items"]}>
            <Routes>
              <Route
                element={
                  <ExportSelectionProvider>
                    <Outlet />
                  </ExportSelectionProvider>
                }
              >
                <Route path="/homebrew/:kind" element={<HomebrewKindPage />} />
              </Route>
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>,
      );

      const message = await within(items()).findByText(text);
      expect(message.closest(".pl-6")).toHaveClass("print:pl-0");
    });
  });

  it("lists only the kind it names, with its Add button", async () => {
    stubApi({});
    renderPage("spells");

    expect(await within(spells()).findByText("No homebrew spells yet.")).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "Spells",
    ]);
    expect(screen.getByRole("button", { name: "Add spell" })).toBeVisible();
  });

  it("shows the not-found panel for a word that is no kind, even one an object inherits", () => {
    stubApi({});
    renderPage("constructor");

    expect(screen.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
  });

  it("lists each homebrew row under its kind, with its edition and what it is", async () => {
    stubApi({ items: [sunblade] });
    renderPage();

    const row = (await within(items()).findByText("Sunblade")).closest("li");
    if (!row) throw new Error("no row");
    expect(row).toHaveTextContent("2024 rules");
    expect(row).toHaveTextContent("Martial melee weapon • Rare");
    expect(row).toHaveTextContent("A blade of radiance.");
  });

  it("puts Delete on the card's name line and Edit in the footer of its detail", async () => {
    stubApi({ items: [sunblade] });
    renderPage();

    const name = await within(items()).findByRole("button", { name: "Sunblade" });
    const nameLine = name.parentElement as HTMLElement;
    expect(within(nameLine).getByRole("button", { name: "Delete Sunblade" })).toBeInTheDocument();
    expect(within(items()).queryByRole("button", { name: "Edit Sunblade" })).toBeNull();

    fireEvent.click(name);
    const detail = screen.getByRole("dialog", { name: "Sunblade" });
    expect(within(detail).getByRole("button", { name: "Edit Sunblade" })).toHaveTextContent("Edit");
  });

  it("opens the detail of a row with no rules text, so it can still be edited", async () => {
    const { entries: _entries, ...bare } = sunblade.json;
    stubApi({ items: [{ ...sunblade, json: bare }] });
    renderPage();

    await editRow(items(), "Sunblade");

    expect(
      within(screen.getByRole("dialog", { name: "Sunblade" })).getByText("No description."),
    ).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Edit Sunblade" })).toBeInTheDocument();
  });

  it("chips a spell row with its level, school, concentration and ritual", async () => {
    const light = {
      id: "s2",
      name: "Glimmer",
      edition: "one",
      level: 0,
      school: "V",
      concentration: true,
      ritual: true,
      json: { ...ward, name: "Glimmer", level: 0, school: "V", source: "HB" },
      createdAt: CREATED_AT,
    };
    stubApi({ spells: [light] });
    renderPage("spells");

    const row = (await within(spells()).findByText("Glimmer")).closest("li");
    expect(row).toHaveTextContent(/Cantrip.*Evocation.*Concentration.*Ritual/);
  });

  it("names the field a rejected value sits in, beside it in either mode, and sends nothing", async () => {
    const fetchMock = stubApi({});
    renderPage("spells");

    fireEvent.click(within(spells()).getByRole("button", { name: "Add spell" }));
    fireEvent.change(field("textbox", "Name"), { target: { value: "" } });
    click("Save");
    expect(field("textbox", "Name")).toHaveAccessibleDescription();

    mode("JSON");
    typeJson("Spell JSON", JSON.stringify({ ...ward, level: 12 }));
    click("Save");

    expect(field("textbox", "Spell JSON")).toHaveAccessibleDescription(/^level: /);
    expect(writesOf(fetchMock)).toEqual([]);
  });

  it("holds a step whose field fails until it is fixed, then walks on to a review of the entry", async () => {
    stubApi({});
    renderPage("spells");

    fireEvent.click(within(spells()).getByRole("button", { name: "Add spell" }));
    expect(editor()).toHaveTextContent("Step 1 of 2");
    expect(within(editor()).getByRole("heading", { name: "Basics" })).toBeInTheDocument();
    expect(within(editor()).getByRole("heading", { name: "Casting" })).toBeInTheDocument();
    expect(click("Previous")).toHaveAttribute("aria-disabled", "true");
    fireEvent.change(field("textbox", "Name"), { target: { value: "" } });
    click("Next");
    expect(editor()).toHaveTextContent("Step 1 of 2");
    expect(field("textbox", "Name")).toHaveAccessibleDescription();
    expect(field("textbox", "Name")).toHaveFocus();
    expect(field("textbox", "Material component")).not.toHaveAccessibleDescription();

    fireEvent.change(field("textbox", "Name"), { target: { value: "Brineburst" } });
    fireEvent.keyDown(field("textbox", "Name"), { key: "Enter" });
    expect(within(editor()).getByRole("heading", { name: "Effect" })).toBeInTheDocument();
    expect(editor()).toHaveTextContent("Step 2 of 2");
    click("Next");
    expect(within(editor()).getByRole("tab", { name: "Preview" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(within(editor()).getByRole("tab", { name: "Preview" })).toHaveFocus();
    expect(within(editor()).getByRole("heading", { name: "Brineburst" })).toBeInTheDocument();
    mode("Step by step");
    expect(within(editor()).getByRole("heading", { name: "Effect" })).toBeInTheDocument();
  });

  it("jumps to a step by its named button, and holds a jump past a step whose field fails", () => {
    stubApi({});
    renderPage("spells");

    fireEvent.click(within(spells()).getByRole("button", { name: "Add spell" }));
    const steps = within(editor()).getByRole("navigation", { name: "Steps" });
    expect(within(steps).getByRole("button", { name: "Basics & Casting" })).toHaveAttribute(
      "aria-current",
      "step",
    );
    fireEvent.click(within(steps).getByRole("button", { name: "Effect" }));
    expect(within(editor()).getByRole("heading", { name: "Effect" })).toBeInTheDocument();
    expect(within(steps).getByRole("button", { name: "Effect" })).toHaveAttribute(
      "aria-current",
      "step",
    );

    fireEvent.click(within(steps).getByRole("button", { name: "Basics & Casting" }));
    fireEvent.change(field("textbox", "Name"), { target: { value: "" } });
    fireEvent.click(within(steps).getByRole("button", { name: "Preview" }));
    expect(within(editor()).getByRole("heading", { name: "Basics" })).toBeInTheDocument();
    expect(field("textbox", "Name")).toHaveFocus();
  });

  it("cancels from the footer, asking first where the entry changed", () => {
    stubApi({});
    renderPage("spells");
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);

    fireEvent.click(within(spells()).getByRole("button", { name: "Add spell" }));
    click("Cancel");
    expect(confirm).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(within(spells()).getByRole("button", { name: "Add spell" }));
    fireEvent.change(field("textbox", "Name"), { target: { value: "Brineburst" } });
    click("Cancel");
    expect(confirm).toHaveBeenCalledOnce();
    expect(editor()).toBeInTheDocument();
  });

  it("opens a new item on the weapon example's form, naming each code, and swaps it for the type picked", async () => {
    stubApi({});
    renderPage();

    fireEvent.click(within(items()).getByRole("button", { name: "Add item" }));
    expect(field("combobox", "Type")).toHaveTextContent("Melee weapon");
    const basics = within(editor()).getByRole("region", { name: "Basics" });
    expect(within(basics).queryByRole("combobox", { name: "Rules" })).toBeNull();
    mode("Preview");
    expect(field("combobox", "Rules")).toHaveTextContent("2024");
    mode("Step by step");
    stepTo("Combat");
    expect(field("combobox", "Damage type")).toHaveTextContent("Slashing");
    fireEvent.change(field("combobox", "Damage"), { target: { value: "1d" } });
    click("Next");
    expect(field("combobox", "Damage")).toHaveAccessibleDescription(
      "Not dice notation, such as 1d8 or 2d6",
    );
    expect(field("combobox", "Damage")).toHaveFocus();
    fireEvent.change(field("combobox", "Damage"), { target: { value: "1d8" } });
    expect(field("combobox", "Damage")).not.toHaveAccessibleDescription();
    expect(
      within(editor()).getByRole("button", { name: "Properties Versatile" }),
    ).toBeInTheDocument();

    pick("Start from", "Armor");
    expect(field("spinbutton", "Armor class")).toHaveValue(14);
    expect(within(editor()).queryByRole("combobox", { name: "Damage type" })).toBeNull();

    pick("Start from", "Gear");
    expect(editor()).toHaveTextContent("Only a weapon or armor has fields here.");

    pick("Start from", "Weapon");
    stepTo("Magic");
    expect(field("combobox", "Rarity")).toHaveTextContent("Rare");
    expect(field("combobox", "Bonus 1 to")).toHaveTextContent("Attack and damage");
    expect(field("spinbutton", "Bonus 1 amount")).toHaveValue(1);
    stepTo("Rules text");
    expect(field("textbox", "Rules text")).toHaveValue(
      (ITEM_STARTERS[0].entry.entries as string[]).join("\n\n"),
    );
  });

  it("shows the wondrous example's bonuses and attunement on the Magic step, and writes each in upstream's shape", () => {
    stubApi({});
    renderPage();

    fireEvent.click(within(items()).getByRole("button", { name: "Add item" }));
    pick("Start from", "Wondrous item");
    stepTo("Magic");
    expect(field("combobox", "Attunement")).toHaveTextContent("Required");
    expect(field("combobox", "Bonus 1 to")).toHaveTextContent("Saving throws");
    expect(field("combobox", "Bonus 2 to")).toHaveTextContent("Concentration saves");
    expect(field("spinbutton", "Bonus 2 amount")).toHaveValue(2);
    expect(field("combobox", "Bonus 6 to")).toHaveTextContent("Spell save DC");
    expect(field("combobox", "Bonus 8 to")).toHaveTextContent("Critical hit on");
    expect(field("spinbutton", "Bonus 8 amount")).toHaveValue(19);
    fireEvent.change(field("spinbutton", "Bonus 6 amount"), { target: { value: "2" } });

    fireEvent.click(within(editor()).getByRole("button", { name: "Remove bonus 3" }));
    click("Add a bonus");
    fireEvent.click(field("combobox", "Bonus 8 to"));
    expect(screen.queryByRole("option", { name: "Attack and damage" })).toBeNull();
    expect(screen.queryByRole("option", { name: "Saving throws" })).toBeNull();
    fireEvent.click(screen.getByRole("option", { name: "AC" }));
    fireEvent.change(field("spinbutton", "Bonus 8 amount"), { target: { value: "1" } });
    expect(within(editor()).queryByRole("button", { name: "Add a bonus" })).toBeInTheDocument();

    pick("Attunement", "Required by…");
    fireEvent.change(field("textbox", "Attuned by"), { target: { value: "by a sorcerer" } });

    mode("JSON");
    const entry = JSON.parse(jsonText("Item JSON"));
    expect(entry).toMatchObject({
      reqAttune: "by a sorcerer",
      bonusAc: "+1",
      bonusSpellSaveDc: "+2",
      critThreshold: 19,
    });
    expect(entry).not.toHaveProperty("bonusAbilityCheck");
  });

  it("shows the wondrous example's ability and speed changes as rows, and writes each in upstream's shape", () => {
    stubApi({});
    renderPage();

    fireEvent.click(within(items()).getByRole("button", { name: "Add item" }));
    pick("Start from", "Wondrous item");
    stepTo("Effects");
    expect(field("combobox", "Ability change 1 ability")).toHaveTextContent("Wisdom");
    expect(field("combobox", "Ability change 1 rule")).toHaveTextContent("Raises by");
    expect(field("spinbutton", "Ability change 1 amount")).toHaveValue(1);
    expect(field("combobox", "Speed change 1 speed")).toHaveTextContent("Flying");
    expect(field("spinbutton", "Speed change 1 feet")).toHaveValue(30);

    pick("Ability change 1 rule", "Sets to");
    pick("Ability change 1 ability", "Strength");
    fireEvent.change(field("spinbutton", "Ability change 1 amount"), { target: { value: "19" } });
    click("Add an ability change");
    pick("Ability change 2 ability", "Dexterity");
    pick("Speed change 1 rule", "Equal to");
    pick("Speed change 1 matches", "Walking");
    click("Add a speed change");
    pick("Speed change 2 speed", "Every speed");
    fireEvent.change(field("spinbutton", "Speed change 2 feet"), { target: { value: "10" } });
    mode("JSON");
    const entry = JSON.parse(jsonText("Item JSON"));
    expect(entry.ability).toEqual({ static: { str: 19 } });
    expect(entry.modifySpeed).toEqual({ equal: { fly: "walk" }, bonus: { "*": 10 } });
  });

  it("shows the wondrous example's vulnerability, and adds another", () => {
    stubApi({});
    renderPage();

    fireEvent.click(within(items()).getByRole("button", { name: "Add item" }));
    pick("Start from", "Wondrous item");
    stepTo("Defenses");
    const vulnerable = within(editor()).getByRole("button", {
      name: "Damage vulnerabilities Thunder",
    });
    expect(within(editor()).getByRole("button", { name: "Resistances None" })).toBeInTheDocument();
    fireEvent.click(vulnerable);
    fireEvent.click(within(editor()).getByRole("checkbox", { name: "Cold" }));
    expect(
      within(editor()).getByRole("button", { name: "Damage vulnerabilities Thunder, Cold" }),
    ).toBeInTheDocument();
    mode("JSON");
    const entry = JSON.parse(jsonText("Item JSON"));
    expect(entry.vulnerable).toEqual(["thunder", "cold"]);
  });

  it("keeps the body fixed and scrolls each column, the field reference and the JSON on their own", () => {
    stubApi({});
    renderPage();

    fireEvent.click(within(items()).getByRole("button", { name: "Add item" }));
    const body = editor().querySelector("section[aria-labelledby]");
    expect(body).toHaveClass("overflow-hidden");
    expect(body).not.toHaveAttribute("tabindex");
    stepTo("Magic");
    const column = within(editor()).getByRole("region", { name: "Effects" });
    expect(column.className).not.toMatch(/overflow-y-auto/);
    expect(column.querySelector(":scope > h3 + div")?.className).toMatch(/overflow-y-auto/);

    mode("JSON");
    const reference = within(editor()).getByRole("region", { name: "Field Reference" });
    expect(reference.className).not.toMatch(/overflow-y-auto/);
    expect(within(reference).getByLabelText("Fields", { exact: true }).className).toMatch(
      /overflow-y-auto/,
    );
    expect(field("textbox", "Item JSON").closest('[class*="overflow-y-auto"]')).not.toBe(reference);
    expect(body).toHaveClass("overflow-hidden");
  });

  it("opens the JSON with every object's fields in alphabetical order", () => {
    stubApi({});
    renderPage();

    fireEvent.click(within(items()).getByRole("button", { name: "Add item" }));
    pick("Start from", "Wondrous item");
    mode("JSON");
    const keysOf = (value: unknown): string[][] =>
      value && typeof value === "object" && !Array.isArray(value)
        ? [Object.keys(value), ...Object.values(value).flatMap(keysOf)]
        : Array.isArray(value)
          ? value.flatMap(keysOf)
          : [];
    for (const keys of keysOf(JSON.parse(jsonText("Item JSON")))) {
      expect(keys).toEqual([...keys].sort((a, b) => a.localeCompare(b)));
    }
  });

  it("lists a problem in a field the step shows no control for, as a gear item's pasted damage", () => {
    stubApi({});
    renderPage();

    fireEvent.click(within(items()).getByRole("button", { name: "Add item" }));
    pick("Start from", "Gear");
    mode("JSON");
    typeJson(
      "Item JSON",
      JSON.stringify({
        ...JSON.parse(jsonText("Item JSON")),
        dmg1: "1d",
        critThreshold: "x",
      }),
    );
    mode("Step by step");
    click("Save");

    expect(within(editor()).getByRole("heading", { name: "Combat" })).toBeInTheDocument();
    expect(within(editor()).queryByRole("combobox", { name: "Damage" })).toBeNull();
    const alerts = within(editor())
      .getAllByRole("alert")
      .map((alert) => alert.textContent);
    expect(alerts.some((text) => text?.includes("dmg1"))).toBe(true);

    mode("JSON");
    const { dmg1: _dmg1, ...rest } = JSON.parse(jsonText("Item JSON"));
    typeJson("Item JSON", JSON.stringify(rest));
    mode("Step by step");
    click("Save");
    expect(within(editor()).getByRole("heading", { name: "Magic" })).toBeInTheDocument();
    const shown = within(editor())
      .getAllByRole("alert")
      .map((alert) => alert.textContent);
    expect(shown.some((text) => text?.includes("critThreshold"))).toBe(true);
  });

  it("shows a versatile die only for a Versatile weapon, and drops it with the property", () => {
    stubApi({});
    renderPage();

    fireEvent.click(within(items()).getByRole("button", { name: "Add item" }));
    stepTo("Combat");
    expect(field("combobox", "Versatile damage")).toHaveValue("1d10");
    fireEvent.click(within(editor()).getByRole("button", { name: "Properties Versatile" }));
    fireEvent.click(within(editor()).getByRole("checkbox", { name: /^Versatile/ }));
    expect(within(editor()).queryByRole("combobox", { name: "Versatile damage" })).toBeNull();
    mode("JSON");
    expect(JSON.parse(jsonText("Item JSON"))).not.toHaveProperty("dmg2");
  });

  it("drops a weapon's attack when its type turns to armor", async () => {
    stubApi({});
    renderPage();

    fireEvent.click(within(items()).getByRole("button", { name: "Add item" }));
    expect(field("spinbutton", "Value (gp)")).toHaveValue(1500);
    fireEvent.change(field("spinbutton", "Value (gp)"), { target: { value: "15.5" } });
    pick("Type", "Shield");
    mode("JSON");

    const entry = JSON.parse(jsonText("Item JSON"));
    expect(entry).toMatchObject({ type: "S", name: "Sunfire Blade", rarity: "rare", value: 1550 });
    expect(entry).not.toHaveProperty("dmg1");
    expect(entry).not.toHaveProperty("weaponCategory");
    expect(entry).not.toHaveProperty("bonusWeapon");
  });

  it("states the advantage an item grants through the form, and drops a roll's target when the roll changes", async () => {
    stubApi({});
    renderPage();

    fireEvent.click(within(items()).getByRole("button", { name: "Add item" }));
    stepTo("Effects");
    click("Add an effect");
    pick("Effect 1 roll", "Skill");
    pick("Effect 1 skill", "Stealth");
    fireEvent.change(field("textbox", "Effect 1 condition"), {
      target: { value: "in dim light" },
    });
    const entry = () => {
      mode("JSON");
      const text = jsonText("Item JSON");
      mode("Step by step");
      return JSON.parse(text);
    };
    expect(entry().advantage).toEqual([
      { mode: "advantage", roll: "skill", target: "Stealth", condition: "in dim light" },
    ]);

    pick("Effect 1 roll", "Saving throw");
    expect(entry().advantage).toEqual([
      { mode: "advantage", roll: "save", condition: "in dim light" },
    ]);

    click("Remove effect 1");
    expect(entry()).not.toHaveProperty("advantage");
  });

  it("lists a homebrew skill after the built-in skills in an item's advantage picker", async () => {
    stubApi({ skills: [sailing] });
    renderPage();

    fireEvent.click(within(items()).getByRole("button", { name: "Add item" }));
    stepTo("Effects");
    click("Add an effect");
    pick("Effect 1 roll", "Skill");
    fireEvent.click(field("combobox", "Effect 1 skill"));
    await screen.findByRole("option", { name: "Sailing" });
    const options = screen.getAllByRole("option").map((option) => option.textContent);
    expect(options.slice(-2)).toEqual(["Survival", "Sailing"]);
  });

  it("states an item's senses through the form, one range each, and drops the field when none is left", async () => {
    stubApi({});
    renderPage();

    fireEvent.click(within(items()).getByRole("button", { name: "Add item" }));
    stepTo("Effects");
    fireEvent.change(field("spinbutton", "Truesight (ft.)"), { target: { value: "30" } });
    fireEvent.change(field("spinbutton", "Darkvision (ft.)"), { target: { value: "120" } });
    const entry = () => {
      mode("JSON");
      const text = jsonText("Item JSON");
      mode("Step by step");
      return JSON.parse(text);
    };
    expect(entry().senses).toEqual([{ darkvision: 120 }, { truesight: 30 }]);

    fireEvent.change(field("spinbutton", "Darkvision (ft.)"), { target: { value: "" } });
    expect(entry().senses).toEqual([{ truesight: 30 }]);

    fireEvent.change(field("spinbutton", "Truesight (ft.)"), { target: { value: "0" } });
    expect(entry()).not.toHaveProperty("senses");
  });

  it("sets an item's skill proficiency and expertise through the form, and drops the field when none is left", async () => {
    stubApi({});
    renderPage();

    fireEvent.click(within(items()).getByRole("button", { name: "Add item" }));
    stepTo("Effects");
    fireEvent.click(within(editor()).getByRole("button", { name: "Skill proficiencies None" }));
    fireEvent.click(within(editor()).getByRole("checkbox", { name: "Intimidation" }));
    fireEvent.click(within(editor()).getByRole("checkbox", { name: "Stealth" }));
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    fireEvent.click(within(editor()).getByRole("button", { name: "Skill expertise None" }));
    fireEvent.click(within(editor()).getByRole("checkbox", { name: "Intimidation" }));
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    const entry = () => {
      mode("JSON");
      const text = jsonText("Item JSON");
      mode("Step by step");
      return JSON.parse(text);
    };
    expect(entry().skillProficiencies).toEqual([{ intimidation: true, stealth: true }]);
    expect(entry().expertise).toEqual([{ intimidation: true }]);

    fireEvent.click(within(editor()).getByRole("button", { name: "Skill expertise Intimidation" }));
    fireEvent.click(within(editor()).getByRole("checkbox", { name: "Intimidation" }));
    expect(entry()).not.toHaveProperty("expertise");
  });

  it("leaves skills stated as alternatives to the JSON, and does not flatten them", async () => {
    stubApi({});
    renderPage();

    fireEvent.click(within(items()).getByRole("button", { name: "Add item" }));
    mode("JSON");
    const picked = {
      ...JSON.parse(jsonText("Item JSON")),
      skillProficiencies: [{ any: 1 }],
    };
    typeJson("Item JSON", JSON.stringify(picked));
    mode("Step by step");
    stepTo("Effects");

    expect(within(editor()).getByText(/skill proficiencies as alternatives/)).toBeInTheDocument();
    expect(
      within(editor()).queryByRole("button", { name: /^Skill proficiencies/ }),
    ).not.toBeInTheDocument();
  });

  it("adds and removes an item's spells through the form, and drops the field when none is left", async () => {
    stubApi({});
    renderPage();

    fireEvent.click(within(items()).getByRole("button", { name: "Add item" }));
    stepTo("Effects");
    fireEvent.change(field("textbox", "Spell"), { target: { value: "Fireball" } });
    click("Add a spell");
    fireEvent.change(field("textbox", "Spell"), { target: { value: "shield|phb" } });
    click("Add a spell");
    const entry = () => {
      mode("JSON");
      const text = jsonText("Item JSON");
      mode("Step by step");
      return JSON.parse(text);
    };
    expect(entry().attachedSpells).toEqual(["Fireball", "shield|phb"]);

    click("Remove Fireball");
    expect(entry().attachedSpells).toEqual(["shield|phb"]);

    click("Remove shield|phb");
    expect(entry()).not.toHaveProperty("attachedSpells");
  });

  it("leaves spells grouped by frequency to the JSON, and does not flatten them", async () => {
    stubApi({});
    renderPage();

    fireEvent.click(within(items()).getByRole("button", { name: "Add item" }));
    mode("JSON");
    const grouped = {
      ...JSON.parse(jsonText("Item JSON")),
      attachedSpells: { will: ["mage hand"] },
    };
    typeJson("Item JSON", JSON.stringify(grouped));
    mode("Step by step");
    stepTo("Effects");

    expect(within(editor()).queryByRole("textbox", { name: "Spell" })).toBeNull();
    expect(within(editor()).getByText(/groups its spells/)).toBeInTheDocument();
  });

  it("lists the fields the sheet reads, and the rules text, by name ahead of an item's JSON", async () => {
    stubApi({});
    renderPage();

    fireEvent.click(within(items()).getByRole("button", { name: "Add item" }));
    expect(within(editor()).queryByText("Field Reference")).toBeNull();
    mode("JSON");
    const reference = within(editor()).getByRole("region", { name: "Field Reference" });
    const keys = within(reference)
      .getAllByRole("term")
      .map((term) => term.textContent ?? "");
    expect(keys).toEqual([...keys].sort((a, b) => a.localeCompare(b)));
    expect(within(reference).getByText("entries").nextSibling).toHaveTextContent(/only displays/);
    expect(reference).not.toHaveTextContent(/not listed/);

    fireEvent.change(within(reference).getByRole("searchbox", { name: "Search fields" }), {
      target: { value: "copper" },
    });
    expect(
      within(reference)
        .getAllByRole("term")
        .map((term) => term.textContent),
    ).toEqual(["value"]);
    fireEvent.change(within(reference).getByRole("searchbox", { name: "Search fields" }), {
      target: { value: "nothing like this" },
    });
    expect(reference).toHaveTextContent("No field matches");
    fireEvent.change(within(reference).getByRole("searchbox", { name: "Search fields" }), {
      target: { value: "" },
    });

    const hide = within(editor()).getByRole("button", { name: "Hide field reference" });
    expect(hide).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(hide);
    expect(within(editor()).queryByRole("region", { name: "Field Reference" })).toBeNull();
    const show = within(editor()).getByRole("button", { name: "Show field reference" });
    expect(show).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(show);
    const reopened = within(editor()).getByRole("region", { name: "Field Reference" });
    expect(within(reopened).getByText("value").nextSibling).toHaveTextContent(/copper/);
    expect(within(reopened).getByText("ability")).toBeInTheDocument();
    expect(
      reopened.compareDocumentPosition(field("textbox", "Item JSON")) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("lists every field the sheet reads off a spell, its rules text among them, beside the spell's JSON", () => {
    stubApi({});
    renderPage("spells");

    fireEvent.click(within(spells()).getByRole("button", { name: "Add spell" }));
    mode("JSON");
    const reference = within(editor()).getByRole("region", { name: "Field Reference" });
    const terms = () =>
      within(reference)
        .getAllByRole("term")
        .map((term) => term.textContent ?? "");
    expect(terms()).toEqual(
      Object.keys(appliedSpellFieldsSchema.shape).sort((a, b) => a.localeCompare(b)),
    );
    expect(within(reference).getByText("entries").nextSibling).toHaveTextContent(/{@damage 8d6}/);
    expect(within(reference).getByText("meta").nextSibling).toHaveTextContent(/ritual/);

    const search = within(reference).getByRole("searchbox", { name: "Search fields" });
    fireEvent.change(search, { target: { value: "concentration" } });
    expect(terms()).toEqual(["duration"]);
    fireEvent.change(search, { target: { value: "damageInf" } });
    expect(terms()).toEqual(["damageInflict"]);
    fireEvent.change(search, { target: { value: "nothing like this" } });
    expect(reference).toHaveTextContent("No field matches");

    fireEvent.click(within(editor()).getByRole("button", { name: "Hide field reference" }));
    expect(within(editor()).queryByRole("region", { name: "Field Reference" })).toBeNull();
    fireEvent.click(within(editor()).getByRole("button", { name: "Show field reference" }));
    expect(
      within(editor())
        .getByRole("region", { name: "Field Reference" })
        .compareDocumentPosition(field("textbox", "Spell JSON")) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("offers no example to pick for a spell", () => {
    stubApi({});
    renderPage("spells");

    fireEvent.click(within(spells()).getByRole("button", { name: "Add spell" }));
    expect(within(editor()).queryByRole("combobox", { name: "Start from" })).toBeNull();
    expect(field("combobox", "School")).toHaveTextContent("Evocation");
  });

  it("offers no example to pick for a row being edited", async () => {
    stubApi({ items: [sunblade] });
    renderPage();

    await editRow(items(), "Sunblade");
    expect(within(editor()).queryByRole("combobox", { name: "Start from" })).toBeNull();
  });

  it("previews the whole spell as its catalog detail shows it, and returns to the same step", async () => {
    stubApi({});
    renderPage("spells");

    fireEvent.click(within(spells()).getByRole("button", { name: "Add spell" }));
    click("Next");
    fireEvent.change(field("textbox", "Rules text"), {
      target: { value: "Brine deals {@damage 3d4} cold damage.\n\nIt stings." },
    });
    mode("Preview");

    const preview = editor();
    const roll = await within(preview).findByText("3d4");
    expect(roll).toHaveAttribute("data-rollable", "true");
    expect(within(preview).getByRole("heading", { name: "Brinelash" })).toBeInTheDocument();
    expect(preview).toHaveTextContent("Homebrew");
    expect(preview).toHaveTextContent("Level: 2nd");
    expect(preview).toHaveTextContent("School: Evocation");
    expect(preview).toHaveTextContent("Casting time: 1 action");
    expect(preview).toHaveTextContent("Range: 60 feet");
    expect(preview).toHaveTextContent("Components: V, S, M (a pinch of sea salt)");
    expect(preview).toHaveTextContent("Duration: Concentration, up to 1 minute");
    expect(preview).not.toHaveTextContent("{@damage");
    expect(preview).toHaveTextContent("It stings.");
    expect(preview).toHaveTextContent("Using a Higher-Level Spell Slot");
    expect(within(preview).queryByRole("textbox")).toBeNull();

    mode("Step by step");
    expect(editor()).toHaveTextContent("Step 2 of 2");
    expect(field("textbox", "Rules text")).toHaveValue(
      "Brine deals {@damage 3d4} cold damage.\n\nIt stings.",
    );
  });

  it("previews the JSON draft as it stands, says so while it holds a problem, and returns to JSON", async () => {
    stubApi({});
    renderPage();

    fireEvent.click(within(items()).getByRole("button", { name: "Add item" }));
    mode("JSON");
    typeJson(
      "Item JSON",
      JSON.stringify({
        ...JSON.parse(jsonText("Item JSON")),
        name: "Moonfire Blade",
        optionalfeatures: ["replicate magic item|tce"],
      }),
    );
    mode("Preview");
    expect(
      await within(editor()).findByRole("heading", { name: "Moonfire Blade" }),
    ).toBeInTheDocument();
    expect(editor()).toHaveTextContent("Attack bonus: +1");
    expect(editor()).toHaveTextContent("Damage: 1d8 + 1 slashing (1d10 + 1 versatile)");
    expect(editor()).toHaveTextContent(
      "An Artificer can replicate this item with the Replicate Magic Item infusion.",
    );

    mode("JSON");
    expect(within(editor()).getByRole("tab", { name: "JSON" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    typeJson("Item JSON", "{");
    mode("Preview");
    expect(editor()).toHaveTextContent("Nothing to preview until the item has no problems.");
  });

  it("switches between step by step and JSON by a labelled tab, by keyboard too", () => {
    stubApi({});
    renderPage("spells");

    fireEvent.click(within(spells()).getByRole("button", { name: "Add spell" }));
    const tabs = within(editor()).getByRole("tablist", { name: "Spell editor" });
    const steps = within(tabs).getByRole("tab", { name: "Step by step" });
    const json = within(tabs).getByRole("tab", { name: "JSON" });
    expect(steps).toHaveAttribute("aria-selected", "true");
    expect(within(editor()).getByRole("tabpanel", { name: "Step by step" })).toBeInTheDocument();

    fireEvent.keyDown(steps, { key: "ArrowRight" });
    expect(json).toHaveAttribute("aria-selected", "true");
    expect(json).toHaveFocus();
    expect(within(editor()).getByRole("tabpanel", { name: "JSON" })).toContainElement(
      field("textbox", "Spell JSON"),
    );

    typeJson("Spell JSON", "{");
    fireEvent.keyDown(json, { key: "Home" });
    expect(json).toHaveAttribute("aria-selected", "true");
    expect(json).toHaveFocus();

    typeJson("Spell JSON", JSON.stringify(ward));
    fireEvent.keyDown(json, { key: "Home" });
    expect(steps).toHaveAttribute("aria-selected", "true");
    expect(steps).toHaveFocus();
    expect(field("textbox", "Name")).toHaveValue("Coastal Ward");
  });

  it("fills the form from a pasted entry, and creates it with the chosen edition, leaving its source to the server", async () => {
    const stored = {
      id: "s1",
      name: ward.name,
      edition: "classic",
      level: 2,
      school: "A",
      concentration: false,
      ritual: false,
      json: { ...ward, source: "HB" },
      createdAt: CREATED_AT,
    };
    const fetchMock = stubApi({}, [{ status: 201, body: stored }]);
    renderPage("spells");

    fireEvent.click(within(spells()).getByRole("button", { name: "Add spell" }));
    pick("Rules", "2014");
    mode("JSON");
    typeJson("Spell JSON", JSON.stringify({ ...ward, source: "PHB" }));
    mode("Step by step");

    expect(field("textbox", "Name")).toHaveValue("Coastal Ward");
    expect(field("combobox", "School")).toHaveTextContent("Abjuration");
    expect(field("combobox", "Duration")).toHaveTextContent("Instantaneous");
    click("Save");

    await waitFor(() =>
      expect(writesOf(fetchMock)).toEqual([
        {
          url: "/api/homebrew/spells",
          method: "POST",
          body: { ...ward, edition: "classic" },
        },
      ]),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("stays in JSON until its text parses", async () => {
    stubApi({});
    renderPage("spells");

    fireEvent.click(within(spells()).getByRole("button", { name: "Add spell" }));
    mode("JSON");
    typeJson("Spell JSON", "{ name: ");
    mode("Step by step");

    expect(field("textbox", "Spell JSON")).toHaveAccessibleDescription(/^entry: Not valid JSON/);
  });

  it("carries a change across both modes, and keeps a field the form does not show", async () => {
    const charged = { ...sunblade, json: { ...sunblade.json, charges: 3 } };
    const fetchMock = stubApi({ items: [charged] }, [{ status: 200, body: charged }]);
    renderPage();

    await editRow(items(), "Sunblade");
    fireEvent.change(field("textbox", "Name"), { target: { value: "Moonblade" } });
    mode("JSON");
    const entry = JSON.parse(jsonText("Item JSON"));
    expect(entry).toMatchObject({ name: "Moonblade", charges: 3 });

    typeJson("Item JSON", JSON.stringify({ ...entry, rarity: "legendary" }));
    mode("Step by step");
    stepTo("Magic");
    expect(field("combobox", "Rarity")).toHaveTextContent("Legendary");
    click("Save");

    const { source: _source, ...rest } = charged.json;
    await waitFor(() =>
      expect(writesOf(fetchMock)).toEqual([
        {
          url: "/api/homebrew/items/i1",
          method: "PUT",
          body: { ...rest, name: "Moonblade", rarity: "legendary", edition: "one" },
        },
      ]),
    );
  });

  it("writes a spell's range, duration and upcast text in upstream's shapes", async () => {
    stubApi({});
    renderPage("spells");

    fireEvent.click(within(spells()).getByRole("button", { name: "Add spell" }));
    pick("Range", "Feet");
    fireEvent.change(field("spinbutton", "Distance"), { target: { value: "15" } });
    pick("Area", "Cone");
    pick("Range", "Miles");
    pick("Range", "Feet");
    pick("Duration", "Timed");
    pick("Duration", "Instantaneous");
    pick("Duration", "Timed");
    fireEvent.click(field("checkbox", "Concentration"));
    click("Next");
    fireEvent.change(field("textbox", "At higher levels"), { target: { value: "More cold." } });
    mode("JSON");

    expect(JSON.parse(jsonText("Spell JSON"))).toMatchObject({
      range: { type: "cone", distance: { type: "feet", amount: 15 } },
      duration: [{ type: "timed", duration: { type: "minute", amount: 1 }, concentration: true }],
      entriesHigherLevel: [
        { type: "entries", name: "Using a Higher-Level Spell Slot", entries: ["More cold."] },
      ],
    });
  });

  it("keeps a casting time's trigger, and the rest of the entry's spans, through a cleared number", async () => {
    const shield = {
      ...ward,
      time: [
        { number: 1, unit: "reaction", condition: "when you are hit" },
        { number: 1, unit: "minute" },
      ],
      meta: { ritual: true },
      entriesHigherLevel: [
        { type: "entries", name: "Using a Higher-Level Spell Slot", entries: ["More."] },
      ],
    };
    stubApi({});
    renderPage("spells");

    fireEvent.click(within(spells()).getByRole("button", { name: "Add spell" }));
    mode("JSON");
    typeJson("Spell JSON", JSON.stringify(shield));
    mode("Step by step");
    const time = field("spinbutton", "Casting time");
    fireEvent.change(time, { target: { value: "" } });
    fireEvent.change(time, { target: { value: "1" } });
    fireEvent.click(field("checkbox", "Ritual"));
    pick("Rules", "2014");
    mode("JSON");

    const entry = JSON.parse(jsonText("Spell JSON"));
    expect(entry.time).toEqual(shield.time);
    expect(entry).not.toHaveProperty("meta");
    expect(entry.entriesHigherLevel[0].name).toBe("At Higher Levels");
  });

  it("takes a save holding a problem to the step that shows it, and names a cantrip's upgrade", async () => {
    const fetchMock = stubApi({});
    renderPage("spells");

    fireEvent.click(within(spells()).getByRole("button", { name: "Add spell" }));
    pick("Level", "Cantrip");
    mode("JSON");
    const entry = JSON.parse(jsonText("Spell JSON"));
    expect(entry.entriesHigherLevel[0].name).toBe("Cantrip Upgrade");

    typeJson("Spell JSON", JSON.stringify({ ...entry, entries: "loose" }));
    mode("Step by step");
    click("Save");

    expect(within(editor()).getByRole("heading", { name: "Effect" })).toBeInTheDocument();
    expect(within(editor()).getByText(/expected array/i)).toBeInTheDocument();
    expect(field("textbox", "Cantrip upgrade")).toBeInTheDocument();
    expect(writesOf(fetchMock)).toEqual([]);
  });

  it("edits a row in a modal, starting from its entry without the stamped source, and returns focus", async () => {
    const fetchMock = stubApi({ items: [sunblade] }, [{ status: 200, body: sunblade }]);
    renderPage();

    fireEvent.click(await within(items()).findByRole("button", { name: "Sunblade" }));
    const edit = within(items()).getByRole("button", { name: "Edit Sunblade" });
    edit.focus();
    fireEvent.click(edit);
    expect(screen.getByRole("dialog", { name: "Edit Sunblade" })).toBeInTheDocument();
    expect(editor()).not.toHaveTextContent("apply to every character");
    mode("JSON");
    const { source: _source, ...entry } = sunblade.json;
    expect(JSON.parse(jsonText("Item JSON"))).toEqual(entry);
    click("Save");

    await waitFor(() =>
      expect(writesOf(fetchMock)).toEqual([
        { url: "/api/homebrew/items/i1", method: "PUT", body: { ...entry, edition: "one" } },
      ]),
    );
    await waitFor(() => expect(edit).toHaveFocus());
  });

  it("asks before closing over unsaved changes, and closes without asking where there are none", () => {
    stubApi({});
    renderPage();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);

    const add = within(items()).getByRole("button", { name: "Add item" });
    add.focus();
    fireEvent.click(add);
    mode("JSON");
    mode("Step by step");
    click("Close");
    expect(confirm).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(add).toHaveFocus();

    fireEvent.click(add);
    fireEvent.change(field("textbox", "Name"), { target: { value: "Moonfire Blade" } });
    click("Close");
    expect(confirm).toHaveBeenCalledWith("Discard your changes to New item?");
    expect(field("textbox", "Name")).toHaveValue("Moonfire Blade");

    confirm.mockReturnValue(true);
    click("Close");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(add).toHaveFocus();
  });

  it("says why a save failed, such as a name another row holds", async () => {
    stubApi({}, [
      { status: 409, body: { error: 'The homebrew spell s9 is already named "Coastal Ward"' } },
    ]);
    renderPage("spells");

    fireEvent.click(within(spells()).getByRole("button", { name: "Add spell" }));
    click("Save");

    expect(await within(editor()).findByText(/^Save failed: .*already named/)).toBeInTheDocument();
  });

  describe("a held class's hit die", () => {
    const stored = { ...CLASS_STARTERS[0].entry, source: "HB" };
    const { source: _source, ...entry } = stored;
    const warden = {
      id: "c1",
      name: "Warden",
      edition: "one",
      json: stored,
      createdAt: CREATED_AT,
      hitDie: 10,
    };
    /** A character holding `classId`, or a catalog class without one. */
    const holder = (id: string, name: string, classId?: string) => {
      const record = characterRecord(id, name);
      return classId
        ? {
            ...record,
            definition: { ...record.definition, levels: [{ class: { homebrewId: classId } }] },
          }
        : record;
    };
    const editWarden = async (faces: number) => {
      await editRow(screen.getByRole("region", { name: "Classes" }), "Warden");
      await loaded();
      const draft = JSON.stringify({ ...entry, hd: { number: 1, faces } });
      mode("JSON");
      typeJson("Class JSON", draft);
      return draft;
    };
    const save = () => within(editor()).getByRole("button", { name: "Save" });
    const note = () => within(editor()).queryByRole("button", { name: "Why Save is unavailable" });
    const ok = { status: 200, body: warden };
    /** Waits for the character list the hold reads to settle as `status`. */
    const charactersRead = (client: QueryClient, status: "success" | "error") =>
      waitFor(() => expect(client.getQueryState(charactersKey)?.status).toBe(status));

    it("holds Save on a new die, naming and linking the character that holds the class", async () => {
      stubApi({ classes: [warden], characters: [holder("x1", "Vex", "c1")] }, [ok]);
      renderPage("classes");

      await editWarden(8);
      await waitFor(() => expect(save()).toHaveAttribute("aria-disabled", "true"));
      fireEvent.click(save());
      fireEvent.click(note() as HTMLElement);

      expect(
        within(editor()).getByText(
          "Warden is held by this character, so its hit die stays d10. Keep d10, or add a class with another name for the new die.",
        ),
      ).toBeVisible();
      expect(within(editor()).getByRole("link", { name: "Vex" })).toHaveAttribute(
        "href",
        "/characters/x1",
      );
    });

    it("links every holder and no other character, in three columns", async () => {
      stubApi({
        classes: [warden],
        characters: [holder("a", "Vex", "c1"), holder("b", "Ash", "c1"), holder("c", "Bram")],
      });
      renderPage("classes");

      await editWarden(8);
      fireEvent.click(
        await within(editor()).findByRole("button", { name: "Why Save is unavailable" }),
      );

      expect(within(editor()).getByText(/^Warden is held by these characters,/)).toBeVisible();
      expect(
        within(editor())
          .getAllByRole("link")
          .map((link) => link.textContent),
      ).toEqual(["Vex", "Ash"]);
      expect(within(editor()).getByRole("list")).toHaveClass("columns-3", "gap-x-4");
    });

    it("frees Save once the die matches the stored one", async () => {
      const fetchMock = stubApi({ classes: [warden], characters: [holder("x1", "Vex", "c1")] }, [
        ok,
      ]);
      renderPage("classes");

      await editWarden(8);
      await waitFor(() => expect(save()).toHaveAttribute("aria-disabled", "true"));
      // The PUT this click must not send would show up in the one write counted below.
      fireEvent.click(save());
      typeJson(
        "Class JSON",
        JSON.stringify({ ...entry, name: "Keeper", hd: { number: 1, faces: 10 } }),
      );

      expect(note()).toBeNull();
      expect(save()).not.toHaveAttribute("aria-disabled", "true");
      fireEvent.click(save());
      // The row's detail stays open beneath the editor that closed.
      await waitFor(() => expect(document.querySelectorAll("dialog[open]")).toHaveLength(1));
      expect(writesOf(fetchMock)).toMatchObject([
        { method: "PUT", url: "/api/homebrew/classes/c1" },
      ]);
    });

    it("saves a new die on a class no character holds", async () => {
      const fetchMock = stubApi({ classes: [warden], characters: [holder("c", "Bram")] }, [ok]);
      const client = renderPage("classes");

      await editWarden(8);
      await charactersRead(client, "success");
      expect(note()).toBeNull();
      fireEvent.click(save());

      await waitFor(() => expect(writesOf(fetchMock)).toHaveLength(1));
    });

    it("holds Save for a character holding the class at a later level", async () => {
      const multiclass = characterRecord("m1", "Ash");
      stubApi({
        classes: [warden],
        characters: [
          {
            ...multiclass,
            definition: {
              ...multiclass.definition,
              levels: [...multiclass.definition.levels, { class: { homebrewId: "c1" } }],
            },
          },
        ],
      });
      renderPage("classes");

      await editWarden(8);

      await waitFor(() => expect(save()).toHaveAttribute("aria-disabled", "true"));
    });

    it("orders the footer Cancel, the info button, then Save", async () => {
      stubApi({ classes: [warden], characters: [holder("x1", "Vex", "c1")] });
      renderPage("classes");

      await editWarden(8);
      const info = await within(editor()).findByRole("button", { name: "Why Save is unavailable" });
      const cancel = within(editor()).getByRole("button", { name: "Cancel" });

      expect(cancel.compareDocumentPosition(info) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(info.compareDocumentPosition(save()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it("shows no info button while the draft does not parse", async () => {
      stubApi({ classes: [warden], characters: [holder("x1", "Vex", "c1")] });
      renderPage("classes");

      await editWarden(8);
      await within(editor()).findByRole("button", { name: "Why Save is unavailable" });
      typeJson("Class JSON", "{");

      expect(note()).toBeNull();
      expect(save()).not.toHaveAttribute("aria-disabled", "true");
    });

    it("leaves Save available, with no info button, while the holders load", async () => {
      const fetchMock = stubApi({ classes: [warden] });
      const answer = fetchMock.getMockImplementation();
      fetchMock.mockImplementation((input, init) =>
        String(input) === "/api/characters"
          ? new Promise<Response>(() => {})
          : (answer as NonNullable<typeof answer>)(input, init),
      );
      const client = renderPage("classes");

      await editWarden(8);
      await waitFor(() =>
        expect(client.getQueryState(charactersKey)?.fetchStatus).toBe("fetching"),
      );

      expect(note()).toBeNull();
      expect(save()).not.toHaveAttribute("aria-disabled", "true");
    });

    it("holds Save on a character that took the class after the editor opened", async () => {
      const lists = { classes: [warden], characters: [holder("c", "Bram")] };
      stubApi(lists);
      const client = renderPage("classes");

      await editRow(screen.getByRole("region", { name: "Classes" }), "Warden");
      await charactersRead(client, "success");
      lists.characters = [holder("c", "Bram"), holder("x1", "Vex", "c1")];
      mode("JSON");
      typeJson("Class JSON", JSON.stringify({ ...entry, hd: { number: 1, faces: 8 } }));

      await waitFor(() => expect(save()).toHaveAttribute("aria-disabled", "true"));
      fireEvent.click(note() as HTMLElement);
      expect(within(editor()).getByRole("link", { name: "Vex" })).toHaveAttribute(
        "href",
        "/characters/x1",
      );
    });

    describe("when the characters cannot be read", () => {
      /** Edits Warden onto d8 while `/characters` fails, until `answer` is swapped for a list. */
      const unchecked = async () => {
        const lists = { classes: [warden] } as Record<string, unknown[]>;
        const fetchMock = stubApi(lists, [ok]);
        const answer = fetchMock.getMockImplementation() as NonNullable<
          ReturnType<typeof fetchMock.getMockImplementation>
        >;
        let failing = true;
        fetchMock.mockImplementation(async (input, init) =>
          failing && String(input) === "/api/characters"
            ? json(500, { error: "down" })
            : answer(input, init),
        );
        const client = renderPage("classes");
        await editWarden(8);
        await charactersRead(client, "error");
        return {
          fetchMock,
          recover: (characters: unknown[]) => {
            lists.characters = characters;
            failing = false;
          },
        };
      };

      it("holds Save, says the holders went unchecked and offers a retry", async () => {
        const { fetchMock } = await unchecked();

        expect(save()).toHaveAttribute("aria-disabled", "true");
        fireEvent.click(save());
        fireEvent.click(note() as HTMLElement);
        expect(
          within(editor()).getByText(
            "Couldn't check which characters hold this class, so Save waits until they are checked. A held class keeps its hit die, d10.",
          ),
        ).toBeVisible();
        expect(within(editor()).getByRole("button", { name: "Retry" })).toBeVisible();
        expect(writesOf(fetchMock)).toHaveLength(0);
      });

      it("frees Save on a retry that finds no holder", async () => {
        const { fetchMock, recover } = await unchecked();
        recover([holder("c", "Bram")]);
        fireEvent.click(note() as HTMLElement);
        fireEvent.click(within(editor()).getByRole("button", { name: "Retry" }));

        await waitFor(() => expect(save()).not.toHaveAttribute("aria-disabled", "true"));
        expect(note()).toBeNull();
        expect(save()).toHaveFocus();
        fireEvent.click(save());
        await waitFor(() => expect(writesOf(fetchMock)).toHaveLength(1));
      });

      it("links each holder a retry finds, and keeps Save held", async () => {
        const { recover } = await unchecked();
        recover([holder("a", "Vex", "c1"), holder("b", "Ash", "c1"), holder("c", "Bram")]);
        fireEvent.click(note() as HTMLElement);
        fireEvent.click(within(editor()).getByRole("button", { name: "Retry" }));

        await waitFor(() =>
          expect(
            within(editor())
              .queryAllByRole("link")
              .map((link) => link.textContent),
          ).toEqual(["Vex", "Ash"]),
        );
        expect(save()).toHaveAttribute("aria-disabled", "true");
        expect(save()).toHaveFocus();
      });

      it("keeps one retry at a time, saying it is checking", async () => {
        const { fetchMock } = await unchecked();
        const answer = fetchMock.getMockImplementation() as NonNullable<
          ReturnType<typeof fetchMock.getMockImplementation>
        >;
        fetchMock.mockImplementation((input, init) =>
          String(input) === "/api/characters"
            ? new Promise<Response>(() => {})
            : answer(input, init),
        );
        const reads = () =>
          fetchMock.mock.calls.filter(([url]) => String(url) === "/api/characters").length;
        fireEvent.click(note() as HTMLElement);
        fireEvent.click(within(editor()).getByRole("button", { name: "Retry" }));
        const checking = await within(editor()).findByRole("button", { name: "Checking…" });
        const before = reads();

        expect(checking).toHaveAttribute("aria-disabled", "true");
        fireEvent.click(checking);
        expect(reads()).toBe(before);
        expect(save()).toHaveAttribute("aria-disabled", "true");
      });

      it("frees Save once the die is back to the stored one", async () => {
        const { fetchMock } = await unchecked();
        typeJson("Class JSON", JSON.stringify({ ...entry, hd: { number: 1, faces: 10 } }));

        expect(note()).toBeNull();
        expect(save()).not.toHaveAttribute("aria-disabled", "true");
        fireEvent.click(save());
        await waitFor(() => expect(writesOf(fetchMock)).toHaveLength(1));
      });
    });

    it("never reads the characters to edit an item", async () => {
      const fetchMock = stubApi({ items: [sunblade] });
      renderPage();

      await editRow(items(), "Sunblade");

      expect(within(editor()).getByRole("button", { name: "Save" })).toBeVisible();
      expect(fetchMock.mock.calls.some(([url]) => String(url) === "/api/characters")).toBe(false);
    });

    describe("refused by the API on a list that missed the holder", () => {
      const error =
        "Warden is held by Vex, so its hit die stays d10. Keep d10, or add a class with another name for the new die.";
      /** Edits Warden onto d8 against a list naming no holder, and saves into the refusal. */
      const refuse = async () => {
        const fetchMock = stubApi({ classes: [warden], characters: [holder("c", "Bram")] }, [
          { status: 409, body: { error, characters: [{ id: "x1", name: "Vex" }] } },
          ok,
        ]);
        const client = renderPage("classes");
        const draft = await editWarden(8);
        await charactersRead(client, "success");
        fireEvent.click(save());
        return { fetchMock, draft };
      };

      it("keeps the draft, holds Save and links the holders the refusal names", async () => {
        const { fetchMock, draft } = await refuse();

        expect(await within(editor()).findByRole("alert")).toHaveTextContent(
          `Save failed: ${error}`,
        );
        expect(jsonText("Class JSON")).toBe(draft);
        expect(save()).toHaveAttribute("aria-disabled", "true");
        fireEvent.click(save());
        fireEvent.click(note() as HTMLElement);
        expect(within(editor()).getByRole("link", { name: "Vex" })).toHaveAttribute(
          "href",
          "/characters/x1",
        );
        expect(writesOf(fetchMock)).toHaveLength(1);
      });

      it("frees Save once the die is back to the stored one", async () => {
        const { fetchMock } = await refuse();
        await waitFor(() => expect(save()).toHaveAttribute("aria-disabled", "true"));
        typeJson("Class JSON", JSON.stringify({ ...entry, hd: { number: 1, faces: 10 } }));

        expect(note()).toBeNull();
        expect(save()).not.toHaveAttribute("aria-disabled", "true");
        fireEvent.click(save());
        await waitFor(() => expect(writesOf(fetchMock)).toHaveLength(2));
      });
    });
  });
  describe("a held feat a spell was picked for", () => {
    const stored = {
      id: "f1",
      name: "Ironbound",
      edition: "one",
      json: { name: "Ironbound", source: "HB" },
      createdAt: CREATED_AT,
    };
    const picker = (id: string, name: string, picked: boolean) => {
      const record = characterRecord(id, name);
      return {
        ...record,
        definition: {
          ...record.definition,
          feats: [{ ref: { homebrewId: "f1" } }],
          spells: picked
            ? [
                {
                  ref: { name: "Druidcraft", source: "XPHB" },
                  prepared: false,
                  pickedFor: { kind: "feat", ref: { name: "Ironbound", source: "HB" } },
                },
              ]
            : [],
        },
      };
    };
    const rename = async (name: string) => {
      await editRow(screen.getByRole("region", { name: "Feats" }), "Ironbound");
      fireEvent.change(field("textbox", "Name"), { target: { value: name } });
    };
    const save = () => within(editor()).getByRole("button", { name: "Save" });

    it("holds Save on a rename, naming and linking only the character who picked", async () => {
      stubApi({
        feats: [stored],
        characters: [picker("x1", "Vex", true), picker("x2", "Bram", false)],
      });
      renderPage("feats");

      await rename("Ironbound II");
      await waitFor(() => expect(save()).toHaveAttribute("aria-disabled", "true"));
      fireEvent.click(within(editor()).getByRole("button", { name: "Why Save is unavailable" }));

      expect(
        within(editor()).getByText(
          "Ironbound is held by this character, who picked spells for it, so it keeps its name. Keep Ironbound, or add a feat with the new name.",
        ),
      ).toBeVisible();
      expect(within(editor()).getByRole("link", { name: "Vex" })).toHaveAttribute(
        "href",
        "/characters/x1",
      );
      expect(within(editor()).queryByRole("link", { name: "Bram" })).toBeNull();
    });

    it("saves a rename no holder picked spells for", async () => {
      const fetchMock = stubApi({ feats: [stored], characters: [picker("x2", "Bram", false)] }, [
        { status: 200, body: stored },
      ]);
      const client = renderPage("feats");

      await rename("Ironbound II");
      await waitFor(() => expect(client.getQueryState(charactersKey)?.status).toBe("success"));
      fireEvent.click(save());

      await waitFor(() => expect(writesOf(fetchMock)).toHaveLength(1));
    });
  });

  it("refuses to delete a row a character holds, naming each character", async () => {
    const fetchMock = stubApi({ items: [sunblade] }, [
      {
        status: 409,
        body: {
          error: "This item is referenced by a character and cannot be deleted",
          characters: [{ id: "c1", name: "Vex" }],
        },
      },
    ]);
    renderPage();

    fireEvent.click(await within(items()).findByRole("button", { name: "Delete Sunblade" }));
    const dialog = screen.getByRole("dialog", { name: "Delete Sunblade?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));

    expect(await within(dialog).findByRole("link", { name: "Vex" })).toHaveAttribute(
      "href",
      "/characters/c1",
    );
    expect(within(dialog).getByRole("button", { name: "Delete" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    expect(writesOf(fetchMock)).toEqual([
      { url: "/api/homebrew/items/i1", method: "DELETE", body: undefined },
    ]);
  });

  it("creates a skill from its name and ability, and chips the ability", async () => {
    const fetchMock = stubApi({}, [{ status: 201, body: sailing }]);
    renderPage("skills");

    fireEvent.click(
      within(screen.getByRole("region", { name: "Skills" })).getByRole("button", {
        name: "Add skill",
      }),
    );
    fireEvent.change(field("textbox", "Name"), { target: { value: "Sailing" } });
    pick("Ability", "Wisdom");
    click("Save");

    await waitFor(() =>
      expect(writesOf(fetchMock)).toEqual([
        {
          url: "/api/homebrew/skills",
          method: "POST",
          body: expect.objectContaining({ name: "Sailing", ability: "wis", edition: "one" }),
        },
      ]),
    );
  });

  it("creates a flat skill from its name and Flat bonus", async () => {
    const fetchMock = stubApi({}, [{ status: 201, body: sailing }]);
    renderPage("skills");

    fireEvent.click(
      within(screen.getByRole("region", { name: "Skills" })).getByRole("button", {
        name: "Add skill",
      }),
    );
    fireEvent.change(field("textbox", "Name"), { target: { value: "Cartography" } });
    pick("Ability", "Flat bonus");
    click("Save");

    await waitFor(() =>
      expect(writesOf(fetchMock)).toEqual([
        {
          url: "/api/homebrew/skills",
          method: "POST",
          body: expect.objectContaining({ name: "Cartography", ability: "flat" }),
        },
      ]),
    );
  });

  describe("a skill's Ability select", () => {
    const openSailing = async () => {
      await editRow(screen.getByRole("region", { name: "Skills" }), "Sailing");
      return field("combobox", "Ability");
    };
    const holdersNote = async () => {
      fireEvent.click(
        await within(editor()).findByRole("button", { name: "Who holds this skill" }),
      );
      return within(editor());
    };

    it("stays open, and the info icon lists the holders as links with the reset warning", async () => {
      stubApi({ skills: [sailing] }, [], {
        status: 200,
        body: [
          { id: "a", name: "Vex" },
          { id: "b", name: "Ash" },
        ],
      });
      renderPage("skills");

      const select = await openSailing();
      const note = await holdersNote();

      expect(select).toBeEnabled();
      expect(
        note.getByText("Held by the following characters, changing will reset custom values"),
      ).toBeVisible();
      expect(note.getByRole("link", { name: "Vex" })).toHaveAttribute("href", "/characters/a");
      expect(note.getByRole("link", { name: "Ash" })).toHaveAttribute("href", "/characters/b");
    });

    it("shows no icon with no holder", async () => {
      stubApi({ skills: [sailing] }, [], { status: 200, body: [] });
      renderPage("skills");

      const select = await openSailing();

      await waitFor(() => expect(select).toBeEnabled());
      expect(within(editor()).queryByRole("button", { name: "Who holds this skill" })).toBeNull();
    });

    it("says so, with the select still open, when the holders cannot be read", async () => {
      stubApi({ skills: [sailing] }, [], { status: 500, body: { error: "down" } });
      renderPage("skills");

      const select = await openSailing();
      const note = await holdersNote();

      expect(note.getByText(/Couldn't check which characters hold this skill/)).toBeVisible();
      expect(select).toBeEnabled();
    });

    it("shows no icon for a skill not yet saved", () => {
      stubApi({});
      renderPage("skills");

      fireEvent.click(
        within(screen.getByRole("region", { name: "Skills" })).getByRole("button", {
          name: "Add skill",
        }),
      );

      expect(field("combobox", "Ability")).toBeEnabled();
      expect(within(editor()).queryByRole("button", { name: "Who holds this skill" })).toBeNull();
    });
  });

  it("refuses to delete a skill an item names, naming the item beside any character", async () => {
    stubApi({ skills: [sailing] }, [
      {
        status: 409,
        body: {
          error: "This skill is cited by Vex, Compass and cannot be deleted",
          characters: [{ id: "c1", name: "Vex" }],
          items: [{ id: "i2", name: "Compass" }],
        },
      },
    ]);
    renderPage("skills");

    fireEvent.click(
      await within(screen.getByRole("region", { name: "Skills" })).findByRole("button", {
        name: "Delete Sailing",
      }),
    );
    const dialog = screen.getByRole("dialog", { name: "Delete Sailing?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));

    expect(await within(dialog).findByRole("link", { name: "Vex" })).toBeVisible();
    expect(within(dialog).getByText("Compass")).toBeVisible();
    expect(within(dialog).getByRole("button", { name: "Delete" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("deletes a row nothing holds once asked to", async () => {
    const fetchMock = stubApi({ items: [sunblade] }, [{ status: 204 }]);
    renderPage();

    fireEvent.click(await within(items()).findByRole("button", { name: "Delete Sunblade" }));
    fireEvent.click(
      within(screen.getByRole("dialog", { name: "Delete Sunblade?" })).getByRole("button", {
        name: "Delete",
      }),
    );

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(writesOf(fetchMock)).toEqual([
      { url: "/api/homebrew/items/i1", method: "DELETE", body: undefined },
    ]);
  });

  describe("undoing a change", () => {
    const history = (reversible: unknown[], deleted: unknown[] = []) => ({
      history: { reversible, deleted },
    });

    it("disables Undo in the editor until the row has been saved over", async () => {
      const fetchMock = stubApi({ items: [sunblade], ...history([]) });
      renderPage();

      await editRow(items(), "Sunblade");
      const undo = within(editor()).getByRole("button", { name: "Undo" });
      expect(undo).toHaveAttribute("aria-disabled", "true");
      fireEvent.click(undo);

      expect(writesOf(fetchMock)).toEqual([]);
    });

    it("offers no Undo on a new row", async () => {
      stubApi({ ...history([]) });
      renderPage();

      fireEvent.click(within(items()).getByRole("button", { name: "Add item" }));

      expect(within(editor()).queryByRole("button", { name: "Undo" })).toBeNull();
    });

    it("reverts the row from the editor and closes it", async () => {
      const fetchMock = stubApi(
        { items: [sunblade], ...history([{ collection: "items", id: "i1" }]) },
        [{ status: 204 }],
      );
      renderPage();

      await editRow(items(), "Sunblade");
      const undo = within(editor()).getByRole("button", { name: "Undo" });
      await waitFor(() => expect(undo).toHaveAttribute("aria-disabled", "false"));
      fireEvent.click(undo);

      await waitFor(() =>
        expect(screen.queryByRole("dialog", { name: "Edit Sunblade" })).not.toBeInTheDocument(),
      );
      expect(writesOf(fetchMock)).toEqual([
        { url: "/api/homebrew/items/i1/revert", method: "POST", body: undefined },
      ]);
    });

    it("says why the row's own save refused a revert, leaving the editor open", async () => {
      stubApi({ items: [sunblade], ...history([{ collection: "items", id: "i1" }]) }, [
        { status: 409, body: { error: "A character holds it" } },
      ]);
      renderPage();

      await editRow(items(), "Sunblade");
      const undo = within(editor()).getByRole("button", { name: "Undo" });
      await waitFor(() => expect(undo).toHaveAttribute("aria-disabled", "false"));
      fireEvent.click(undo);

      expect(await within(editor()).findByText("Undo failed: A character holds it")).toBeVisible();
    });

    it("toasts a delete and restores the row from the toast's Undo", async () => {
      const fetchMock = stubApi({ items: [sunblade] }, [{ status: 204 }, { status: 204 }]);
      renderPage();

      fireEvent.click(await within(items()).findByRole("button", { name: "Delete Sunblade" }));
      fireEvent.click(
        within(screen.getByRole("dialog", { name: "Delete Sunblade?" })).getByRole("button", {
          name: "Delete",
        }),
      );
      const toast = (await screen.findByText("Deleted Sunblade.")).closest<HTMLElement>(
        '[role="status"]',
      );
      if (!toast) throw new Error("the toast is no status");
      fireEvent.click(within(toast).getByRole("button", { name: "Undo" }));

      await waitFor(() => expect(toast).not.toBeInTheDocument());
      expect(writesOf(fetchMock).map(({ url, method }) => `${method} ${url}`)).toEqual([
        "DELETE /api/homebrew/items/i1",
        "POST /api/homebrew/items/i1/restore",
      ]);
    });

    it("lists recently deleted rows with a Restore button that restores one", async () => {
      const fetchMock = stubApi(
        {
          ...history(
            [],
            [
              {
                collection: "spells",
                id: "s1",
                name: "Coastal Ward",
                edition: "one",
                deletedAt: CREATED_AT,
              },
            ],
          ),
        },
        [{ status: 204 }],
      );
      renderPage("deleted");

      const section = screen.getByRole("region", { name: "Recently deleted" });
      expect(await within(section).findByText("Coastal Ward")).toBeVisible();
      fireEvent.click(within(section).getByRole("button", { name: "Restore Coastal Ward" }));

      await waitFor(() =>
        expect(writesOf(fetchMock)).toEqual([
          { url: "/api/homebrew/spells/s1/restore", method: "POST", body: undefined },
        ]),
      );
    });

    it("lists a deleted subrace and restores it", async () => {
      const fetchMock = stubApi(
        {
          ...history(
            [],
            [
              {
                collection: "subraces",
                id: "u1",
                name: "Moonlit",
                edition: "one",
                deletedAt: CREATED_AT,
              },
            ],
          ),
        },
        [{ status: 204 }],
      );
      renderPage("deleted");

      const section = screen.getByRole("region", { name: "Recently deleted" });
      expect(await within(section).findByText("Moonlit")).toBeVisible();
      fireEvent.click(within(section).getByRole("button", { name: "Restore Moonlit" }));

      await waitFor(() =>
        expect(writesOf(fetchMock)).toEqual([
          { url: "/api/homebrew/subraces/u1/restore", method: "POST", body: undefined },
        ]),
      );
    });

    it("lists a deleted deity, which has no edition, and restores it", async () => {
      const fetchMock = stubApi(
        {
          ...history(
            [],
            [{ collection: "deities", id: "d9", name: "Hestrel", deletedAt: CREATED_AT }],
          ),
        },
        [{ status: 204 }],
      );
      renderPage("deleted");

      const section = screen.getByRole("region", { name: "Recently deleted" });
      expect(await within(section).findByText("Hestrel")).toBeVisible();
      expect(within(section).queryByText(/rules/)).toBeNull();
      fireEvent.click(within(section).getByRole("button", { name: "Restore Hestrel" }));

      await waitFor(() =>
        expect(writesOf(fetchMock)).toEqual([
          { url: "/api/homebrew/deities/d9/restore", method: "POST", body: undefined },
        ]),
      );
    });

    it("names the row holding the name when a restore is refused", async () => {
      stubApi(
        {
          ...history(
            [],
            [
              {
                collection: "items",
                id: "i1",
                name: "Sunblade",
                edition: "one",
                deletedAt: CREATED_AT,
              },
            ],
          ),
        },
        [
          {
            status: 409,
            body: { error: 'The homebrew item i9 is already named "Sunblade" in the one edition' },
          },
        ],
      );
      renderPage("deleted");

      const section = screen.getByRole("region", { name: "Recently deleted" });
      fireEvent.click(await within(section).findByRole("button", { name: "Restore Sunblade" }));

      expect(await within(section).findByRole("alert")).toHaveTextContent(
        'Restore failed: The homebrew item i9 is already named "Sunblade"',
      );
    });
  });

  it("loads a starter picked while the JSON editor is open, and keeps it through the next edit", async () => {
    stubApi({});
    renderPage();

    fireEvent.click(within(items()).getByRole("button", { name: "Add item" }));
    mode("JSON");
    pick("Start from", "Gear");
    const gear = ITEM_STARTERS.find(({ label }) => label === "Gear");
    expect(JSON.parse(jsonText("Item JSON")).name).toBe(gear?.entry.name);

    typeJson("Item JSON", jsonText("Item JSON").replace(`"${gear?.entry.name}"`, '"Lamp"'));
    mode("Step by step");
    expect(field("textbox", "Name")).toHaveValue("Lamp");
  });

  it("chips a race, a class, a background and a feat as their entries state them", async () => {
    const row = (id: string, json: Record<string, unknown>, extra = {}) => ({
      id,
      name: json.name,
      edition: "one",
      json: { ...json, source: "HB" },
      createdAt: CREATED_AT,
      ...extra,
    });
    stubApi({
      races: [row("r1", RACE_STARTERS[0].entry)],
      classes: [row("c1", CLASS_STARTERS[0].entry, { hitDie: 10 })],
      backgrounds: [row("b1", BACKGROUND_STARTERS[0].entry)],
      feats: [row("f1", FEAT_STARTERS[0].entry)],
    });

    const chips = async (kind: string, region: string, name: string) => {
      cleanup();
      renderPage(kind);
      return (await within(screen.getByRole("region", { name: region })).findByText(name)).closest(
        "li",
      );
    };
    expect(await chips("races", "Races", "Duskling")).toHaveTextContent(
      /Medium.*30 ft\..*\+2 DEX \+1 CHA/,
    );
    expect(await chips("classes", "Classes", "Warden")).toHaveTextContent(/d10.*STR.*STR\/CON/);
    expect(await chips("backgrounds", "Backgrounds", "Wayfarer")).toHaveTextContent(
      "Insight, Survival",
    );
    expect(await chips("feats", "Feats", "Ironbound")).toHaveTextContent("STR 13");
  });

  it("shows both chips of a class whose one save matches its primary ability", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const json = { ...CLASS_STARTERS[0].entry, proficiency: ["str"], source: "HB" };
    stubApi({
      classes: [
        { id: "c1", name: "Warden", edition: "one", json, createdAt: CREATED_AT, hitDie: 10 },
      ],
    });
    renderPage("classes");

    const row = (
      await within(screen.getByRole("region", { name: "Classes" })).findByText("Warden")
    ).closest("li");
    expect(within(row as HTMLElement).getAllByText("STR")).toHaveLength(2);
    expect(error.mock.calls.filter(([message]) => String(message).includes("same key"))).toEqual(
      [],
    );
  });

  it("creates a race from pasted JSON, naming a field that fails rather than the whole paste", async () => {
    const fetchMock = stubApi({}, [{ status: 201, body: {} }]);
    renderPage("races");

    fireEvent.click(
      within(screen.getByRole("region", { name: "Races" })).getByRole("button", {
        name: "Add race",
      }),
    );
    mode("JSON");
    const { size: _size, ...sizeless } = RACE_STARTERS[0].entry;
    typeJson("Race JSON", JSON.stringify(sizeless));
    click("Save");
    expect(field("textbox", "Race JSON")).toHaveAccessibleDescription(/^size: /);
    expect(writesOf(fetchMock)).toEqual([]);

    typeJson("Race JSON", JSON.stringify({ ...RACE_STARTERS[0].entry, source: "PHB" }));
    mode("Preview");
    expect(editor()).toHaveTextContent(/Size: Medium.*Speed: 30 ft\./);
    click("Save");

    await waitFor(() =>
      expect(writesOf(fetchMock)).toEqual([
        {
          url: "/api/homebrew/races",
          method: "POST",
          body: { ...RACE_STARTERS[0].entry, edition: "one" },
        },
      ]),
    );
  });

  it("lists every field the sheet reads off a race, its rules text among them, beside the race's JSON", () => {
    stubApi({});
    renderPage("races");

    fireEvent.click(
      within(screen.getByRole("region", { name: "Races" })).getByRole("button", {
        name: "Add race",
      }),
    );
    mode("JSON");
    const reference = within(editor()).getByRole("region", { name: "Field Reference" });
    const terms = () =>
      within(reference)
        .getAllByRole("term")
        .map((term) => term.textContent ?? "");
    expect(terms()).toEqual(
      Object.keys(appliedRaceFieldsSchema.shape).sort((a, b) => a.localeCompare(b)),
    );
    expect(within(reference).getByText("entries").nextSibling).toHaveTextContent(/race trait/);
    expect(within(reference).getByText("resist").nextSibling).toHaveTextContent(/grants nothing/);
    expect(within(reference).getByText("ability").nextSibling).toHaveTextContent(/asks where/);

    const search = within(reference).getByRole("searchbox", { name: "Search fields" });
    fireEvent.change(search, { target: { value: "carrying" } });
    expect(terms()).toEqual(["size"]);
    fireEvent.change(search, { target: { value: "darkv" } });
    expect(terms()).toEqual(["darkvision", "entries", "senses"]);
    fireEvent.change(search, { target: { value: "nothing like this" } });
    expect(reference).toHaveTextContent("No field matches");

    fireEvent.click(within(editor()).getByRole("button", { name: "Hide field reference" }));
    expect(within(editor()).queryByRole("region", { name: "Field Reference" })).toBeNull();
    fireEvent.click(within(editor()).getByRole("button", { name: "Show field reference" }));
    expect(
      within(editor())
        .getByRole("region", { name: "Field Reference" })
        .compareDocumentPosition(field("textbox", "Race JSON")) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("lists every field the sheet reads off a class, its rules text among them, beside the class's JSON", () => {
    stubApi({});
    renderPage("classes");

    fireEvent.click(
      within(screen.getByRole("region", { name: "Classes" })).getByRole("button", {
        name: "Add class",
      }),
    );
    mode("JSON");
    const reference = within(editor()).getByRole("region", { name: "Field Reference" });
    const terms = () =>
      within(reference)
        .getAllByRole("term")
        .map((term) => term.textContent ?? "");
    expect(terms()).toEqual([
      "casterProgression",
      "classFeatures",
      "entries",
      "entriesHigherLevel",
      "hd",
      "multiclassing",
      "name",
      "optionalfeatureProgression",
      "primaryAbility",
      "proficiency",
      "spellcastingAbility",
      "startingEquipment",
      "startingProficiencies",
      "subclassLevel",
    ]);
    expect(within(reference).getByText("entries").nextSibling).toHaveTextContent(/rules text/);
    expect(within(reference).getByText("spellcastingAbility").nextSibling).toHaveTextContent(
      /no spell slots/,
    );
    expect(within(reference).getByText("proficiency").nextSibling).toHaveTextContent(
      /gains these saving throws/,
    );
    expect(within(reference).getByText("startingProficiencies").nextSibling).toHaveTextContent(
      /asked the skill choice/,
    );

    const search = within(reference).getByRole("searchbox", { name: "Search fields" });
    fireEvent.change(search, { target: { value: "hit points" } });
    expect(terms()).toEqual(["hd"]);
    fireEvent.change(search, { target: { value: "save dc" } });
    expect(terms()).toEqual(["spellcastingAbility"]);
    fireEvent.change(search, { target: { value: "nothing like this" } });
    expect(reference).toHaveTextContent("No field matches");

    fireEvent.click(within(editor()).getByRole("button", { name: "Hide field reference" }));
    expect(within(editor()).queryByRole("region", { name: "Field Reference" })).toBeNull();
    fireEvent.click(within(editor()).getByRole("button", { name: "Show field reference" }));
    expect(
      within(editor())
        .getByRole("region", { name: "Field Reference" })
        .compareDocumentPosition(field("textbox", "Class JSON")) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("lists every field the sheet reads off a background, its rules text among them, beside the background's JSON", () => {
    stubApi({});
    renderPage("backgrounds");

    fireEvent.click(
      within(screen.getByRole("region", { name: "Backgrounds" })).getByRole("button", {
        name: "Add background",
      }),
    );
    expect(within(editor()).queryByText("Field Reference")).toBeNull();
    mode("JSON");
    const reference = within(editor()).getByRole("region", { name: "Field Reference" });
    const terms = () =>
      within(reference)
        .getAllByRole("term")
        .map((term) => term.textContent ?? "");
    expect(terms()).toEqual(["entries", "entriesHigherLevel", "name", "skillProficiencies"]);
    expect(within(reference).getByText("entries").nextSibling).toHaveTextContent(/rules text/);
    expect(within(reference).getByText("entries").nextSibling).toHaveTextContent(
      /background features/,
    );
    expect(within(reference).getByText("skillProficiencies").nextSibling).toHaveTextContent(
      /gains them outright/,
    );

    const search = within(reference).getByRole("searchbox", { name: "Search fields" });
    fireEvent.change(search, { target: { value: "isFeature" } });
    expect(terms()).toEqual(["entries"]);
    fireEvent.change(search, { target: { value: "skill" } });
    expect(terms()).toEqual(["skillProficiencies"]);
    fireEvent.change(search, { target: { value: "nothing like this" } });
    expect(reference).toHaveTextContent("No field matches");

    fireEvent.click(within(editor()).getByRole("button", { name: "Hide field reference" }));
    expect(within(editor()).queryByRole("region", { name: "Field Reference" })).toBeNull();
    fireEvent.click(within(editor()).getByRole("button", { name: "Show field reference" }));
    expect(
      within(editor())
        .getByRole("region", { name: "Field Reference" })
        .compareDocumentPosition(field("textbox", "Background JSON")) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("lists every field the sheet reads off a feat, its rules text among them, beside the feat's JSON", () => {
    stubApi({});
    renderPage("feats");

    fireEvent.click(
      within(screen.getByRole("region", { name: "Feats" })).getByRole("button", {
        name: "Add feat",
      }),
    );
    expect(within(editor()).queryByText("Field Reference")).toBeNull();
    mode("JSON");
    const reference = within(editor()).getByRole("region", { name: "Field Reference" });
    const terms = () =>
      within(reference)
        .getAllByRole("term")
        .map((term) => term.textContent ?? "");
    expect(terms()).toEqual(
      Object.keys(appliedFeatFieldsSchema.shape).sort((a, b) => a.localeCompare(b)),
    );
    expect(within(reference).getByText("entries").nextSibling).toHaveTextContent(/rules text/);
    expect(within(reference).getByText("prerequisite").nextSibling).toHaveTextContent(/"level"/);

    const search = within(reference).getByRole("searchbox", { name: "Search fields" });
    fireEvent.change(search, { target: { value: "epic boon" } });
    expect(terms()).toEqual(["category"]);
    fireEvent.change(search, { target: { value: "repeat" } });
    expect(terms()).toEqual(["repeatable"]);
    fireEvent.change(search, { target: { value: "nothing like this" } });
    expect(reference).toHaveTextContent("No field matches");

    fireEvent.click(within(editor()).getByRole("button", { name: "Hide field reference" }));
    expect(within(editor()).queryByRole("region", { name: "Field Reference" })).toBeNull();
    fireEvent.click(within(editor()).getByRole("button", { name: "Show field reference" }));
    expect(
      within(editor())
        .getByRole("region", { name: "Field Reference" })
        .compareDocumentPosition(field("textbox", "Feat JSON")) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("lists every field the sheet reads off a skill, its rules text among them, beside the skill's JSON", () => {
    stubApi({});
    renderPage("skills");

    fireEvent.click(
      within(screen.getByRole("region", { name: "Skills" })).getByRole("button", {
        name: "Add skill",
      }),
    );
    expect(within(editor()).queryByText("Field Reference")).toBeNull();
    mode("JSON");
    const reference = within(editor()).getByRole("region", { name: "Field Reference" });
    const terms = () =>
      within(reference)
        .getAllByRole("term")
        .map((term) => term.textContent ?? "");
    expect(terms()).toEqual(
      Object.keys(appliedSkillFieldsSchema.shape).sort((a, b) => a.localeCompare(b)),
    );
    expect(within(reference).getByText("entries").nextSibling).toHaveTextContent(/rules text/);
    expect(within(reference).getByText("ability").nextSibling).toHaveTextContent(/"flat"/);

    const search = within(reference).getByRole("searchbox", { name: "Search fields" });
    fireEvent.change(search, { target: { value: "modifier" } });
    expect(terms()).toEqual(["ability"]);
    fireEvent.change(search, { target: { value: "nothing like this" } });
    expect(reference).toHaveTextContent("No field matches");

    fireEvent.click(within(editor()).getByRole("button", { name: "Hide field reference" }));
    expect(within(editor()).queryByRole("region", { name: "Field Reference" })).toBeNull();
    fireEvent.click(within(editor()).getByRole("button", { name: "Show field reference" }));
    expect(
      within(editor())
        .getByRole("region", { name: "Field Reference" })
        .compareDocumentPosition(field("textbox", "Skill JSON")) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  const group = (name: string) => within(within(editor()).getByRole("group", { name }));
  const pickIn = (name: string, label: string, option: string) => {
    fireEvent.click(group(name).getByLabelText(label, { selector: FIELD_SELECTOR.combobox }));
    fireEvent.click(screen.getByRole("option", { name: option }));
  };
  const tickIn = (name: string, list: string, ...options: string[]) => {
    fireEvent.click(group(name).getByRole("button", { name: new RegExp(`^${list} `) }));
    for (const option of options) {
      fireEvent.click(within(editor()).getByRole("checkbox", { name: option }));
    }
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
  };
  const typeIn = (name: string, label: string, value: string) =>
    fireEvent.change(group(name).getByLabelText(label, { selector: FIELD_SELECTOR.spinbutton }), {
      target: { value },
    });
  const preview = () => {
    mode("Preview");
    const text = editor().querySelector('[role="tabpanel"]')?.textContent;
    mode("Step by step");
    return text;
  };

  describe("a feat's form", () => {
    const feats = () => screen.getByRole("region", { name: "Feats" });
    const addFeat = () =>
      fireEvent.click(within(feats()).getByRole("button", { name: "Add feat" }));
    const built = {
      name: "Stonewarden",
      entries: FEAT_STARTERS[0].entry.entries,
      prerequisite: [
        { ability: [{ str: 13 }], level: 4 },
        { proficiency: [{ armor: "heavy" }], spellcasting: true },
      ],
      ability: [{ choose: { from: ["str", "dex", "con", "int", "wis", "cha"], count: 1 } }],
      savingThrowProficiencies: [{ choose: { from: ["str", "con"], count: 1 } }],
      skillProficiencies: [{ athletics: true }],
      expertise: [{ anyProficientSkill: 1 }],
      armorProficiencies: [{ heavy: true }],
      languageProficiencies: [{ any: 2 }],
    };

    it("offers its steps beside JSON and Preview", () => {
      stubApi({});
      renderPage("feats");

      addFeat();
      for (const name of ["Step by step", "JSON", "Preview"]) {
        expect(within(editor()).getByRole("tab", { name })).toBeInTheDocument();
      }
      const steps = within(editor()).getByRole("navigation", { name: "Steps" });
      expect(
        within(steps)
          .getAllByRole("button")
          .map((button) => button.textContent),
      ).toEqual([
        "Basics & Rules text",
        "Prerequisites & Ability scores",
        "Proficiencies",
        "Preview",
      ]);
      expect(field("textbox", "Name")).toHaveValue("Ironbound");
    });

    it("builds alternatives, increases and proficiencies in upstream's shapes, and saves what the same JSON pasted saves", async () => {
      const stored = {
        id: "f1",
        name: built.name,
        edition: "one",
        json: { ...built, source: "HB" },
        createdAt: CREATED_AT,
      };
      const fetchMock = stubApi({}, [
        { status: 201, body: stored },
        { status: 201, body: stored },
      ]);
      renderPage("feats");

      addFeat();
      fireEvent.change(field("textbox", "Name"), { target: { value: "Stonewarden" } });
      stepTo("Prerequisites");
      typeIn("Prerequisite 1", "Character level", "4");
      click("Add an alternative");
      tickIn("Prerequisite 2", "Armor or weapon proficiency", "Heavy armor");
      fireEvent.click(group("Prerequisite 2").getByLabelText("Can cast at least one spell"));
      pickIn("Ability score increases", "Granted as", "Choice of any");
      pickIn("Saving throws", "Granted as", "Choice from a list");
      tickIn("Saving throws", "Choose from", "Strength", "Constitution");
      stepTo("Proficiencies");
      pickIn("Skills", "Granted as", "Fixed");
      tickIn("Skills", "Granted", "Athletics");
      pickIn("Expertise", "Granted as", "Choice of any");
      fireEvent.click(within(editor()).getByRole("button", { name: /^Armor / }));
      fireEvent.click(within(editor()).getByRole("checkbox", { name: "Heavy armor" }));
      fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
      pickIn("Languages", "Granted as", "Choice of any");
      typeIn("Languages", "How many", "2");
      const formPreview = preview();
      expect(formPreview).toContain(
        "Prerequisite: Level 4, STR 13; or Heavy armor proficiency, Spellcasting",
      );
      click("Save");
      await waitFor(() => expect(writesOf(fetchMock)).toHaveLength(1));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

      addFeat();
      mode("JSON");
      typeJson("Feat JSON", JSON.stringify(built));
      expect(preview()).toBe(formPreview);
      click("Save");

      await waitFor(() => expect(writesOf(fetchMock)).toHaveLength(2));
      const [fromForm, fromJson] = writesOf(fetchMock);
      expect(fromForm?.body).toEqual({ ...built, edition: "one" });
      expect(fromJson?.body).toEqual(fromForm?.body);
    });

    it("writes a race, a feat and score minimums from the edition's lists", async () => {
      const fetchMock = stubApi({});
      const listed = (url: string) => {
        if (url.startsWith("/api/search?") && url.includes("type=race")) {
          const hit = { type: "race", name: "Elf", source: "XPHB", edition: "one" };
          return { items: [hit], total: 1, limit: 200, offset: 0 };
        }
        if (url.startsWith("/api/feats?")) {
          const json = { name: "Alert", source: "XPHB" };
          return { items: [{ ...json, edition: "one", json }], total: 1 };
        }
        return undefined;
      };
      vi.stubGlobal(
        "fetch",
        vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
          const body = listed(String(input));
          return body ? json(200, body) : fetchMock(input, init);
        }),
      );
      renderPage("feats");

      addFeat();
      stepTo("Prerequisites");
      fireEvent.click(group("Prerequisite 1").getByRole("button", { name: "Add a score minimum" }));
      const minimums = group("Prerequisite 1").getAllByLabelText("Minimum score", {
        selector: FIELD_SELECTOR.spinbutton,
      });
      expect(minimums).toHaveLength(2);
      fireEvent.change(minimums[1] as HTMLElement, { target: { value: "15" } });
      fireEvent.click(
        group("Prerequisite 1").getByRole("button", {
          name: "Remove prerequisite 1 score minimum 1",
        }),
      );
      await settled();
      tickIn("Prerequisite 1", "Race", "Elf");
      await within(editor()).findByRole("button", { name: /^Feat / });
      await settled();
      fireEvent.click(group("Prerequisite 1").getByRole("button", { name: /^Feat / }));
      fireEvent.click(await within(editor()).findByRole("checkbox", { name: "Alert (XPHB)" }));
      fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });

      mode("JSON");
      expect(JSON.parse(jsonText("Feat JSON")).prerequisite).toEqual([
        { ability: [{ str: 15 }], race: [{ name: "elf" }], feat: ["alert|xphb"] },
      ]);
    });

    it("names a count problem beside its own input", () => {
      stubApi({});
      renderPage("feats");

      addFeat();
      stepTo("Proficiencies");
      pickIn("Languages", "Granted as", "Choice of any");
      typeIn("Languages", "How many", "");
      click("Next");

      expect(
        group("Languages").getByLabelText("How many", { selector: FIELD_SELECTOR.spinbutton }),
      ).toHaveAccessibleDescription("How many: a whole number of at least 1");
      expect(
        group("Languages").getByLabelText("Granted as", { selector: FIELD_SELECTOR.combobox }),
      ).not.toHaveAccessibleDescription();

      stepTo("Ability scores");
      pickIn("Ability score increases", "Granted as", "Fixed");
      tickIn("Ability score increases", "Granted", "Constitution");
      typeIn("Ability score increases", "Increase by", "");
      click("Next");
      expect(
        group("Ability score increases").getByLabelText("Increase by", {
          selector: FIELD_SELECTOR.spinbutton,
        }),
      ).toHaveAccessibleDescription("Increase by: a whole number of at least 1");
    });

    it("chips a feat's alternatives as its entry states them", async () => {
      stubApi({
        feats: [
          {
            id: "f1",
            name: built.name,
            edition: "one",
            json: { ...built, source: "HB" },
            createdAt: CREATED_AT,
          },
        ],
      });
      renderPage("feats");

      const row = (await within(feats()).findByText("Stonewarden")).closest("li");
      expect(row).toHaveTextContent("Level 4, STR 13; or Heavy armor proficiency, Spellcasting");
    });

    it("holds a step while a field it shows has a problem, naming it beside the field", () => {
      stubApi({});
      renderPage("feats");

      addFeat();
      stepTo("Prerequisites");
      typeIn("Prerequisite 1", "Character level", "25");
      pickIn("Saving throws", "Granted as", "Choice from a list");
      click("Next");

      expect(within(editor()).getByRole("heading", { name: "Ability scores" })).toBeInTheDocument();
      expect(
        group("Prerequisite 1").getByLabelText("Character level", {
          selector: FIELD_SELECTOR.spinbutton,
        }),
      ).toHaveAccessibleDescription("Prerequisite 1: a character level from 1 to 20");
      const mode = group("Saving throws").getByLabelText("Granted as", {
        selector: FIELD_SELECTOR.combobox,
      });
      expect(mode).toHaveAccessibleDescription("Pick at least one to choose from");

      typeIn("Prerequisite 1", "Character level", "4");
      typeIn("Prerequisite 1", "Minimum score", "31");
      click("Add an alternative");
      click("Next");
      expect(
        group("Prerequisite 1").getByLabelText("Minimum score", {
          selector: FIELD_SELECTOR.spinbutton,
        }),
      ).toHaveAccessibleDescription("Prerequisite 1: a score minimum from 1 to 30");
      expect(group("Prerequisite 2").getByRole("alert")).toHaveTextContent(
        "Prerequisite 2: set at least one requirement",
      );

      typeIn("Prerequisite 1", "Minimum score", "13");
      click("Remove prerequisite 2");
      tickIn("Saving throws", "Choose from", "Wisdom");
      click("Next");
      expect(within(editor()).getByRole("heading", { name: "Proficiencies" })).toBeInTheDocument();
    });

    it("keeps every field and part the form has no control for through an edit", async () => {
      const json = {
        name: "Marked",
        source: "HB",
        category: "G",
        repeatable: true,
        prerequisite: [{ level: 4, campaign: ["Eberron"] }],
        languageProficiencies: [{ draconic: true }, { any: 1 }],
      };
      const stored = { id: "f1", name: "Marked", edition: "one", json, createdAt: CREATED_AT };
      const fetchMock = stubApi({ feats: [stored] }, [{ status: 200, body: stored }]);
      renderPage("feats");

      await editRow(feats(), "Marked");
      fireEvent.change(field("textbox", "Name"), { target: { value: "Twice Marked" } });
      stepTo("Prerequisites");
      expect(group("Prerequisite 1").getByText(/cannot show/)).toBeInTheDocument();
      typeIn("Prerequisite 1", "Character level", "5");
      stepTo("Proficiencies");
      expect(within(editor()).getByText(/languages as alternatives/)).toBeInTheDocument();
      click("Save");

      const { source: _source, ...rest } = json;
      await waitFor(() =>
        expect(writesOf(fetchMock)).toEqual([
          {
            url: "/api/homebrew/feats/f1",
            method: "PUT",
            body: {
              ...rest,
              name: "Twice Marked",
              prerequisite: [{ level: 5, campaign: ["Eberron"] }],
              edition: "one",
            },
          },
        ]),
      );
    });
  });
  describe("a background's form", () => {
    const backgrounds = () => screen.getByRole("region", { name: "Backgrounds" });
    const addBackground = () =>
      fireEvent.click(within(backgrounds()).getByRole("button", { name: "Add background" }));

    const built = {
      name: "Wayfarer",
      skillProficiencies: [{ insight: true, survival: true }],
      entries: BACKGROUND_STARTERS[0].entry.entries,
      languageProficiencies: [{ anyStandard: 2 }],
      ability: [{ con: 1 }],
      feats: [{ "alert|xphb": true }],
      startingEquipment: [{ B: [{ value: 5000 }] }],
    };

    function stubFeats() {
      const stored = {
        id: "b1",
        name: built.name,
        edition: "one",
        json: { ...built, source: "HB" },
        createdAt: CREATED_AT,
      };
      const fetchMock = stubApi({}, [
        { status: 201, body: stored },
        { status: 201, body: stored },
      ]);
      vi.stubGlobal(
        "fetch",
        vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
          if (!String(input).startsWith("/api/feats?")) return fetchMock(input, init);
          const json = { name: "Alert", source: "XPHB" };
          return Response.json({ items: [{ ...json, edition: "one", json }], total: 1 });
        }),
      );
      return fetchMock;
    }

    it("offers its steps beside JSON and Preview", () => {
      stubApi({});
      renderPage("backgrounds");

      addBackground();
      for (const name of ["Step by step", "JSON", "Preview"]) {
        expect(within(editor()).getByRole("tab", { name })).toBeInTheDocument();
      }
      const steps = within(editor()).getByRole("navigation", { name: "Steps" });
      expect(
        within(steps)
          .getAllByRole("button")
          .map((button) => button.textContent),
      ).toEqual([
        "Basics & Rules text",
        "Proficiencies & Ability scores",
        "Feat & Equipment",
        "Preview",
      ]);
      expect(field("textbox", "Name")).toHaveValue("Wayfarer");
    });

    it("saves what the same JSON pasted saves", async () => {
      const fetchMock = stubFeats();
      renderPage("backgrounds");

      addBackground();
      stepTo("Proficiencies");
      pickIn("Languages", "Granted as", "Choice of any");
      typeIn("Languages", "How many", "2");
      pickIn("Ability score increases", "Granted as", "Fixed");
      tickIn("Ability score increases", "Granted", "Constitution");
      stepTo("Feat");
      pickIn("Feat", "Granted as", "Fixed");
      await within(editor()).findByRole("button", { name: /^Granted / });
      await settled();
      tickIn("Feat", "Granted", "Alert (XPHB)");
      fireEvent.change(field("spinbutton", "Gold instead of the items (GP)"), {
        target: { value: "50" },
      });
      click("Save");
      await waitFor(() => expect(writesOf(fetchMock)).toHaveLength(1));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

      addBackground();
      mode("JSON");
      typeJson("Background JSON", JSON.stringify(built));
      click("Save");

      await waitFor(() => expect(writesOf(fetchMock)).toHaveLength(2));
      const [fromForm, fromJson] = writesOf(fetchMock);
      expect(fromForm?.body).toEqual({ ...built, edition: "one" });
      expect(fromJson?.body).toEqual(fromForm?.body);
    });

    it("writes a weighted ability choice in upstream's shape and reads it back from JSON", () => {
      stubApi({});
      renderPage("backgrounds");

      addBackground();
      stepTo("Proficiencies");
      pickIn("Ability score increases", "Granted as", "Weighted choice (+2/+1 or +1/+1/+1)");
      tickIn("Ability score increases", "Choose from", "Intelligence", "Wisdom", "Charisma");
      mode("JSON");
      const written = JSON.parse(jsonView("Background JSON").state.doc.toString());
      const from = ["int", "wis", "cha"];
      expect(written.ability).toEqual([
        { choose: { weighted: { from, weights: [2, 1] } } },
        { choose: { weighted: { from, weights: [1, 1, 1] } } },
      ]);

      mode("Step by step");
      stepTo("Proficiencies");
      expect(
        group("Ability score increases").getByLabelText("Granted as", {
          selector: FIELD_SELECTOR.combobox,
        }),
      ).toHaveTextContent("Weighted choice (+2/+1 or +1/+1/+1)");
    });

    it("holds a step while a field it shows has a problem, and shows it beside the field", () => {
      stubApi({});
      renderPage("backgrounds");

      addBackground();
      stepTo("Proficiencies");
      pickIn("Languages", "Granted as", "Choice of any");
      typeIn("Languages", "How many", "");
      click("Next");

      expect(
        group("Languages").getByLabelText("How many", { selector: FIELD_SELECTOR.spinbutton }),
      ).toHaveAccessibleDescription("How many: a whole number of at least 1");
      expect(within(editor()).getByRole("heading", { name: "Proficiencies" })).toBeInTheDocument();
    });

    it("holds the equipment step on negative gold and says so beside the field", () => {
      stubApi({});
      renderPage("backgrounds");

      addBackground();
      stepTo("Feat");
      fireEvent.change(field("spinbutton", "Gold with the items (GP)"), {
        target: { value: "-1" },
      });
      click("Next");

      expect(within(editor()).getByText("Coins: zero or more gold pieces")).toBeInTheDocument();
      expect(field("spinbutton", "Gold with the items (GP)")).toBeInTheDocument();
    });

    it("keeps every field the form has no control for through an edit", async () => {
      const json = {
        name: "Marked",
        source: "HB",
        page: 7,
        ability: [{ choose: { weighted: { from: ["int", "wis"], weights: [2, 1] } } }],
        feats: [{ anyFromCategory: { category: ["DG"] } }],
        toolProficiencies: [{ anyArtisansTool: 1 }],
        startingEquipment: [{ A: [{ item: "robe|xphb", quantity: 2 }, { special: "vestments" }] }],
      };
      const stored = { id: "b1", name: "Marked", edition: "one", json, createdAt: CREATED_AT };
      const fetchMock = stubApi({ backgrounds: [stored] }, [{ status: 200, body: stored }]);
      renderPage("backgrounds");

      await editRow(backgrounds(), "Marked");
      fireEvent.change(field("textbox", "Name"), { target: { value: "Twice Marked" } });
      stepTo("Proficiencies");
      expect(within(editor()).getByText(/tools as alternatives/)).toBeInTheDocument();
      expect(
        within(editor()).getByText(/ability score increases as alternatives/),
      ).toBeInTheDocument();
      stepTo("Feat");
      expect(within(editor()).getByText(/feat as a pick the form cannot show/)).toBeInTheDocument();
      fireEvent.change(field("spinbutton", "Gold with the items (GP)"), {
        target: { value: "3" },
      });
      fireEvent.click(within(editor()).getByRole("button", { name: /^Remove Robe/ }));
      click("Save");

      const { source: _source, ...rest } = json;
      await waitFor(() =>
        expect(writesOf(fetchMock)).toEqual([
          {
            url: "/api/homebrew/backgrounds/b1",
            method: "PUT",
            body: {
              ...rest,
              name: "Twice Marked",
              startingEquipment: [{ A: [{ special: "vestments" }, { value: 300 }] }],
              edition: "one",
            },
          },
        ]),
      );
    });

    it("writes an item's quantity and reads a classic equipment list", async () => {
      const json = {
        name: "Classic",
        source: "HB",
        startingEquipment: [{ _: [{ item: "rope|phb", quantity: 2 }] }],
      };
      const stored = { id: "b2", name: "Classic", edition: "classic", json, createdAt: CREATED_AT };
      const fetchMock = stubApi({ backgrounds: [stored] }, [{ status: 200, body: stored }]);
      renderPage("backgrounds");

      await editRow(backgrounds(), "Classic");
      stepTo("Feat");
      expect(field("spinbutton", "Rope quantity")).toHaveValue(2);
      fireEvent.change(field("spinbutton", "Rope quantity"), { target: { value: "" } });
      expect(field("spinbutton", "Rope quantity")).toHaveValue(null);
      fireEvent.change(field("spinbutton", "Rope quantity"), { target: { value: "0" } });
      expect(field("spinbutton", "Rope quantity")).toHaveValue(0);
      fireEvent.change(field("spinbutton", "Rope quantity"), { target: { value: "5" } });
      click("Save");

      const { source: _source, ...rest } = json;
      await waitFor(() =>
        expect(writesOf(fetchMock)).toEqual([
          {
            url: "/api/homebrew/backgrounds/b2",
            method: "PUT",
            body: {
              ...rest,
              startingEquipment: [{ _: [{ item: "rope|phb", quantity: 5 }] }],
              edition: "classic",
            },
          },
        ]),
      );
    });
  });
  describe("a race's form", () => {
    const races = () => screen.getByRole("region", { name: "Races" });
    const addRace = () =>
      fireEvent.click(within(races()).getByRole("button", { name: "Add race" }));
    const tick = (label: string) => fireEvent.click(field("checkbox", label));

    const built = {
      name: "Duskling",
      size: ["S", "M"],
      speed: { walk: 30, fly: true, swim: 20 },
      ability: [{ dex: 2, cha: -1 }],
      entries: RACE_STARTERS[0].entry.entries,
      senses: [{ darkvision: 60 }],
      resist: ["cold"],
      immune: ["poison"],
      skillProficiencies: [{ stealth: true }],
      languageProficiencies: [{ anyStandard: 1 }],
    };

    it("offers its steps beside JSON and Preview", () => {
      stubApi({});
      renderPage("races");

      addRace();
      for (const name of ["Step by step", "JSON", "Preview"]) {
        expect(within(editor()).getByRole("tab", { name })).toBeInTheDocument();
      }
      const steps = within(editor()).getByRole("navigation", { name: "Steps" });
      expect(
        within(steps)
          .getAllByRole("button")
          .map((button) => button.textContent),
      ).toEqual([
        "Basics & Rules text",
        "Speed & Ability scores",
        "Senses & Defenses",
        "Proficiencies",
        "Preview",
      ]);
      expect(field("textbox", "Name")).toHaveValue("Duskling");
      stepTo("Speed");
      expect(field("spinbutton", "Walking (ft.)")).toHaveValue(30);
    });

    it("saves what the same JSON pasted saves", async () => {
      const stored = {
        id: "r1",
        name: built.name,
        edition: "one",
        json: { ...built, source: "HB" },
        createdAt: CREATED_AT,
      };
      const fetchMock = stubApi({}, [
        { status: 201, body: stored },
        { status: 201, body: stored },
      ]);
      renderPage("races");

      addRace();
      fireEvent.click(within(editor()).getByRole("button", { name: /^Size / }));
      fireEvent.click(within(editor()).getByRole("checkbox", { name: "Small" }));
      fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
      stepTo("Speed");
      tick("Flying equals walking");
      fireEvent.change(field("spinbutton", "Swimming (ft.)"), { target: { value: "20" } });
      pickIn("Ability score increases", "Granted as", "Fixed");
      fireEvent.change(field("spinbutton", "Dexterity increase"), { target: { value: "2" } });
      fireEvent.change(field("spinbutton", "Charisma increase"), { target: { value: "-1" } });
      stepTo("Senses");
      fireEvent.change(field("spinbutton", "Darkvision (ft.)"), { target: { value: "60" } });
      for (const [list, option] of [
        ["Resistances", "Cold"],
        ["Damage immunities", "Poison"],
      ]) {
        fireEvent.click(within(editor()).getByRole("button", { name: new RegExp(`^${list} `) }));
        fireEvent.click(within(editor()).getByRole("checkbox", { name: option }));
        fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
      }
      stepTo("Proficiencies");
      pickIn("Skills", "Granted as", "Fixed");
      tickIn("Skills", "Granted", "Stealth");
      pickIn("Languages", "Granted as", "Choice of any");
      click("Save");
      await waitFor(() => expect(writesOf(fetchMock)).toHaveLength(1));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

      addRace();
      mode("JSON");
      typeJson("Race JSON", JSON.stringify(built));
      click("Save");

      await waitFor(() => expect(writesOf(fetchMock)).toHaveLength(2));
      const [fromForm, fromJson] = writesOf(fetchMock);
      expect(fromForm?.body).toEqual({ ...built, edition: "one" });
      expect(fromJson?.body).toEqual(fromForm?.body);
    });

    it("holds a step while a field it shows has a problem, and shows it beside the field", () => {
      stubApi({});
      renderPage("races");

      addRace();
      click("Next");
      fireEvent.change(field("spinbutton", "Walking (ft.)"), { target: { value: "" } });
      pickIn("Ability score increases", "Granted as", "Choice from a list");
      click("Next");
      expect(within(editor()).getByText(/^Walking speed: /)).toBeInTheDocument();
      expect(
        group("Ability score increases").getByLabelText("Granted as", {
          selector: FIELD_SELECTOR.combobox,
        }),
      ).toHaveAccessibleDescription("Pick at least one to choose from");
      expect(within(editor()).getByRole("heading", { name: "Speed" })).toBeInTheDocument();

      stepTo("Basics");
      fireEvent.click(within(editor()).getByRole("button", { name: /^Size / }));
      fireEvent.click(within(editor()).getByRole("checkbox", { name: "Medium" }));
      fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
      click("Next");
      expect(within(editor()).getByText("Pick at least one size")).toBeInTheDocument();
      expect(within(editor()).getByRole("heading", { name: "Basics" })).toBeInTheDocument();
    });

    it("sets senses and defenses with the item form's controls", () => {
      stubApi({});
      renderPage("races");

      addRace();
      stepTo("Senses");
      expect(field("spinbutton", "Blindsight (ft.)")).toBeInTheDocument();
      for (const list of ["Resistances", "Damage immunities", "Damage vulnerabilities"]) {
        expect(
          within(editor()).getByRole("button", { name: new RegExp(`^${list} `) }),
        ).toBeInTheDocument();
      }
    });

    it("keeps every field the form has no control for through an edit", async () => {
      const json = {
        name: "Marked",
        source: "HB",
        page: 7,
        size: ["M"],
        speed: { walk: 30, hover: true },
        darkvision: 60,
        ability: [{ str: 1 }, { dex: 1 }],
        resist: [{ choose: { from: ["cold", "fire"] } }, "acid"],
        toolProficiencies: [{ "thieves' tools": true }, { "smith's tools": true }],
        traitTags: ["Natural Armor"],
      };
      const stored = { id: "r1", name: "Marked", edition: "one", json, createdAt: CREATED_AT };
      const fetchMock = stubApi({ races: [stored] }, [{ status: 200, body: stored }]);
      renderPage("races");

      await editRow(races(), "Marked");
      fireEvent.change(field("textbox", "Name"), { target: { value: "Twice Marked" } });
      stepTo("Speed");
      expect(
        within(editor()).getByText(/ability score increases as alternatives/),
      ).toBeInTheDocument();
      fireEvent.change(field("spinbutton", "Swimming (ft.)"), { target: { value: "10" } });
      stepTo("Senses");
      expect(field("spinbutton", "Darkvision (ft.)")).toHaveValue(60);
      stepTo("Proficiencies");
      expect(within(editor()).getByText(/tools as alternatives/)).toBeInTheDocument();
      click("Save");

      const { source: _source, ...rest } = json;
      await waitFor(() =>
        expect(writesOf(fetchMock)).toEqual([
          {
            url: "/api/homebrew/races/r1",
            method: "PUT",
            body: {
              ...rest,
              name: "Twice Marked",
              speed: { walk: 30, hover: true, swim: 10 },
              edition: "one",
            },
          },
        ]),
      );
    });

    it("keeps a sense stated in a shape the form cannot read when another sense changes", async () => {
      const json = { name: "Odd", source: "HB", size: ["M"], speed: 30, truesight: "30" };
      const stored = { id: "r2", name: "Odd", edition: "one", json, createdAt: CREATED_AT };
      const fetchMock = stubApi({ races: [stored] }, [{ status: 200, body: stored }]);
      renderPage("races");

      await editRow(races(), "Odd");
      stepTo("Senses");
      fireEvent.change(field("spinbutton", "Blindsight (ft.)"), { target: { value: "15" } });
      click("Save");

      await waitFor(() =>
        expect(writesOf(fetchMock)[0]?.body).toMatchObject({
          truesight: "30",
          senses: [{ blindsight: 15 }],
        }),
      );
    });
  });

  describe("a class's form", () => {
    const classes = () => screen.getByRole("region", { name: "Classes" });
    const addClass = () =>
      fireEvent.click(within(classes()).getByRole("button", { name: "Add class" }));
    /** Ticks `options` in the list `list` opens, which stays in the page once closed. */
    const tick = (list: string, ...options: string[]) => {
      const button = within(editor()).getByRole("button", { name: new RegExp(`^${list} `) });
      fireEvent.click(button);
      const open = document.getElementById(button.getAttribute("aria-controls") ?? "");
      for (const option of options) {
        fireEvent.click(within(open as HTMLElement).getByRole("checkbox", { name: option }));
      }
      fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    };

    const built = {
      name: "Warden",
      hd: { number: 1, faces: 8 },
      subclassLevel: 3,
      proficiency: ["str", "con", "wis"],
      primaryAbility: [{ str: true, dex: true }],
      entries: CLASS_STARTERS[0].entry.entries,
      startingProficiencies: {
        armor: ["light"],
        armorProficiencies: [{ light: true }],
        weapons: ["simple"],
        skills: [{ choose: { from: ["athletics", "nature"], count: 2 } }],
      },
      startingEquipment: {
        default: ["(a) a mace or (b) a handaxe", "A holy symbol"],
        goldAlternative: "150",
        additionalFromBackground: true,
      },
      multiclassing: {
        requirements: { str: 13, wis: 13 },
        proficienciesGained: { armor: ["light"], armorProficiencies: [{ light: true }] },
      },
      spellcastingAbility: "wis",
      casterProgression: "1/2",
    };

    it("offers its steps beside JSON and Preview", () => {
      stubApi({});
      renderPage("classes");

      addClass();
      for (const name of ["Step by step", "JSON", "Preview"]) {
        expect(within(editor()).getByRole("tab", { name })).toBeInTheDocument();
      }
      const steps = within(editor()).getByRole("navigation", { name: "Steps" });
      expect(
        within(steps)
          .getAllByRole("button")
          .map((button) => button.textContent),
      ).toEqual([
        "Basics & Rules text",
        "Proficiencies & Equipment",
        "Multiclassing & Spellcasting",
        "Features & Resources",
        "Optional features",
        "Preview",
      ]);
      expect(field("textbox", "Name")).toHaveValue("Warden");
      expect(field("combobox", "Hit die")).toHaveTextContent("d10");
    });

    it("saves what the same JSON pasted saves", async () => {
      const stored = {
        id: "c9",
        name: built.name,
        edition: "one",
        hitDie: 8,
        json: { ...built, source: "HB" },
        createdAt: CREATED_AT,
      };
      const fetchMock = stubApi({}, [
        { status: 201, body: stored },
        { status: 201, body: stored },
      ]);
      renderPage("classes");

      addClass();
      pick("Hit die", "d8");
      pick("Subclass at", "Level 3");
      tick("Saving throws", "Wisdom");
      tick("Primary ability", "Dexterity");
      pick("Primary ability needs", "All of them");
      stepTo("Proficiencies");
      tick("Armor", "Light armor");
      tick("Weapons", "Simple weapons");
      pickIn("Skills", "Granted as", "Choice from a list");
      tickIn("Skills", "Choose from", "Athletics", "Nature");
      typeIn("Skills", "How many", "2");
      fireEvent.change(field("textbox", "Equipment choices, one to a line"), {
        target: { value: "(a) a mace or (b) a handaxe\nA holy symbol" },
      });
      fireEvent.change(field("textbox", "Gold instead (GP)"), { target: { value: "150" } });
      fireEvent.click(field("checkbox", "In addition to what the background grants"));
      stepTo("Multiclassing");
      fireEvent.change(field("spinbutton", "Strength minimum"), { target: { value: "13" } });
      fireEvent.change(field("spinbutton", "Wisdom minimum"), { target: { value: "13" } });
      tick("Armor", "Light armor");
      pick("Spellcasting ability", "Wisdom");
      pick("Spell slot progression", "Half caster");
      click("Save");
      await waitFor(() => expect(writesOf(fetchMock)).toHaveLength(1));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

      addClass();
      mode("JSON");
      typeJson("Class JSON", JSON.stringify(built));
      click("Save");

      await waitFor(() => expect(writesOf(fetchMock)).toHaveLength(2));
      const [fromForm, fromJson] = writesOf(fetchMock);
      expect(fromForm?.body).toEqual({ ...built, edition: "one" });
      expect(fromJson?.body).toEqual(fromForm?.body);
    });

    it("adds, edits and removes a class's features per level, saving them beside the row", async () => {
      const warden = {
        id: "c1",
        name: "Warden",
        edition: "one",
        hitDie: 10,
        json: { ...CLASS_STARTERS[0].entry, source: "HB" },
        createdAt: CREATED_AT,
      };
      const stored = [
        { name: "Grove Ward", level: 1, entries: ["A ward."] },
        { name: "Bark Skin", level: 3, entries: ["Tough."] },
      ];
      const fetchMock = stubApi(
        {
          classes: [warden],
          "/api/homebrew/classes/c1/features": stored,
        },
        [{ status: 200, body: warden }],
      );
      renderPage("classes");

      await editRow(classes(), "Warden");
      await loaded();
      stepTo("Features");
      expect(field("textbox", "Feature 1 name")).toHaveValue("Grove Ward");
      expect(field("spinbutton", "Feature 2 level")).toHaveValue(3);
      fireEvent.change(field("textbox", "Feature 2 rules text"), {
        target: { value: "Tougher.\n\nMuch." },
      });
      click("Remove Grove Ward");
      expect(field("textbox", "Feature 1 rules text")).toHaveValue("Tougher.\n\nMuch.");
      click("Add a feature");
      fireEvent.change(field("textbox", "Feature 2 name"), { target: { value: "Storm Step" } });
      fireEvent.change(field("spinbutton", "Feature 2 level"), { target: { value: "5" } });
      fireEvent.change(field("textbox", "Feature 2 rules text"), { target: { value: "Dash." } });
      click("Save");

      await waitFor(() => expect(writesOf(fetchMock, "features")).toHaveLength(1));
      expect(writesOf(fetchMock, "features")[0]).toMatchObject({
        method: "PUT",
        url: "/api/homebrew/classes/c1/features",
        body: [
          { name: "Bark Skin", level: 3, entries: ["Tougher.", "Much."] },
          { name: "Storm Step", level: 5, entries: ["Dash."] },
        ],
      });
      expect(writesOf(fetchMock)[0]?.body).not.toHaveProperty("features");
    });

    it("saves a new class's features to its new id, and removes the row when they fail", async () => {
      const stored = {
        id: "c9",
        name: "Warden",
        edition: "one",
        hitDie: 10,
        json: { ...CLASS_STARTERS[0].entry, source: "HB" },
        createdAt: CREATED_AT,
      };
      const fetchMock = stubApi(
        { "PUT /api/homebrew/classes/c9/features": { status: 500, body: { error: "down" } } },
        [{ status: 201, body: stored }, { status: 204 }],
      );
      renderPage("classes");

      addClass();
      stepTo("Features");
      click("Add a feature");
      fireEvent.change(field("textbox", "Feature 1 name"), { target: { value: "Ward" } });
      fireEvent.change(field("textbox", "Feature 1 rules text"), { target: { value: "x" } });
      click("Save");

      await waitFor(() =>
        expect(fetchMock.mock.calls.some(([, init]) => init?.method === "DELETE")).toBe(true),
      );
      expect(writesOf(fetchMock, "features")[0]).toMatchObject({
        method: "PUT",
        url: "/api/homebrew/classes/c9/features",
        body: [{ name: "Ward", level: 1, entries: ["x"] }],
      });
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/homebrew/classes/c9",
        expect.objectContaining({ method: "DELETE" }),
      );
      expect(editor()).toBeInTheDocument();
    });

    it("offers a way to close when a stored class's features cannot be read", async () => {
      const warden = {
        id: "c1",
        name: "Warden",
        edition: "one",
        hitDie: 10,
        json: { ...CLASS_STARTERS[0].entry, source: "HB" },
        createdAt: CREATED_AT,
      };
      stubApi({
        classes: [warden],
        "GET /api/homebrew/classes/c1/features": { status: 400, body: { error: "bad" } },
      });
      renderPage("classes");

      await editRow(classes(), "Warden");

      expect(await screen.findByText(/bad/)).toBeInTheDocument();
      click("Close");
      await waitFor(() =>
        expect(screen.queryByRole("dialog", { name: "Edit Warden" })).not.toBeInTheDocument(),
      );
    });

    it("holds a feature that shares a name and level with another", () => {
      stubApi({});
      renderPage("classes");

      addClass();
      stepTo("Features");
      for (const at of [1, 2]) {
        click("Add a feature");
        fireEvent.change(field("textbox", `Feature ${at} name`), { target: { value: "Ward" } });
        fireEvent.change(field("textbox", `Feature ${at} rules text`), { target: { value: "x" } });
      }
      click("Next");

      expect(within(editor()).getByText("Two features share a name and level")).toBeInTheDocument();
    });

    it("states option counts by level in the step and in JSON, saving them on the row", async () => {
      const fetchMock = stubApi({ "feature-types": ["EI", "MM"] }, [
        {
          status: 201,
          body: {
            id: "c1",
            name: "Warden",
            edition: "one",
            hitDie: 8,
            json: {},
            createdAt: CREATED_AT,
          },
        },
      ]);
      renderPage("classes");

      addClass();
      stepTo("Optional features");
      click("Add an option count");
      await settled();
      pick("Count 1 feature type", "Eldritch Invocation");
      fireEvent.change(field("spinbutton", "Count 1 level 2 known"), { target: { value: "2" } });
      mode("JSON");
      expect(JSON.parse(jsonText("Class JSON")).optionalfeatureProgression).toEqual([
        { featureType: ["EI"], progression: [0, 2, ...Array<number>(18).fill(0)] },
      ]);

      typeJson(
        "Class JSON",
        JSON.stringify({
          ...JSON.parse(jsonText("Class JSON")),
          optionalfeatureProgression: [{ featureType: ["MM"], progression: { "3": 2 } }],
        }),
      );
      mode("Step by step");
      stepTo("Optional features");
      expect(field("combobox", "Count 1 feature type")).toHaveTextContent("Metamagic");
      expect(field("spinbutton", "Count 1 level 2 known")).toHaveValue(null);
      expect(field("spinbutton", "Count 1 level 9 known")).toHaveValue(2);
      click("Save");

      await waitFor(() => expect(writesOf(fetchMock)).toHaveLength(1));
      expect(writesOf(fetchMock)[0]?.body.optionalfeatureProgression).toEqual([
        { featureType: ["MM"], progression: { "3": 2 } },
      ]);
    });

    it("holds a count that names no feature type", () => {
      stubApi({});
      renderPage("classes");

      addClass();
      stepTo("Optional features");
      click("Add an option count");
      click("Save");

      expect(within(editor()).getByText(/A count names one feature type/)).toBeInTheDocument();
    });

    it("shows counts stored as other than a list as a shape the form cannot show", () => {
      stubApi({});
      renderPage("classes");

      addClass();
      mode("JSON");
      typeJson(
        "Class JSON",
        JSON.stringify({ ...JSON.parse(jsonText("Class JSON")), optionalfeatureProgression: {} }),
      );
      mode("Step by step");
      stepTo("Optional features");

      expect(within(editor()).getByText(/shape the form cannot show/)).toBeInTheDocument();
      expect(within(editor()).queryByRole("button", { name: "Add an option count" })).toBeNull();
    });

    describe("resources", () => {
      const warden = {
        id: "c1",
        name: "Warden",
        edition: "one",
        hitDie: 10,
        json: { ...CLASS_STARTERS[0].entry, source: "HB" },
        createdAt: CREATED_AT,
      };
      const table = (name: string, at: Record<number, number>, resets?: string) => ({
        name,
        ...(resets ? { resets } : {}),
        maximums: Array.from({ length: 20 }, (_, level) => at[level + 1] ?? null),
      });

      it("adds, renames, edits and removes resource tables, saving them as a whole beside the row", async () => {
        const fetchMock = stubApi(
          {
            classes: [warden],
            "/api/homebrew/classes/c1/resources": [
              table("Ki", { 2: 2, 3: 3 }),
              table("Rage", { 1: 2 }, "long-rest"),
            ],
          },
          [{ status: 200, body: warden }],
        );
        renderPage("classes");

        await editRow(classes(), "Warden");
        await loaded();
        stepTo("Resources");
        expect(field("textbox", "Resource 1 name")).toHaveValue("Ki");
        expect(field("spinbutton", "Resource 1 level 1 maximum")).toHaveValue(null);
        expect(field("spinbutton", "Resource 1 level 3 maximum")).toHaveValue(3);
        expect(field("combobox", "Resource 2 resets")).toHaveTextContent("Long rest");
        fireEvent.change(field("textbox", "Resource 1 name"), { target: { value: "Focus" } });
        fireEvent.change(field("spinbutton", "Resource 1 level 3 maximum"), {
          target: { value: "" },
        });
        fireEvent.change(field("spinbutton", "Resource 1 level 20 maximum"), {
          target: { value: "9" },
        });
        pick("Resource 1 resets", "Short rest");
        click("Remove Rage");
        click("Add a resource");
        fireEvent.change(field("textbox", "Resource 2 name"), { target: { value: "Surge" } });
        fireEvent.change(field("spinbutton", "Resource 2 level 5 maximum"), {
          target: { value: "1" },
        });
        click("Save");

        await waitFor(() => expect(writesOf(fetchMock, "resources")).toHaveLength(1));
        expect(writesOf(fetchMock, "resources")[0]).toMatchObject({
          method: "PUT",
          url: "/api/homebrew/classes/c1/resources",
          body: [table("Focus", { 2: 2, 20: 9 }, "short-rest"), table("Surge", { 5: 1 })],
        });
        expect(writesOf(fetchMock)[0]?.body).not.toHaveProperty("resources");
      });

      it("shows the same tables in the step and in JSON", async () => {
        stubApi({
          classes: [warden],
          "/api/homebrew/classes/c1/resources": [table("Ki", { 2: 2 })],
        });
        renderPage("classes");

        await editRow(classes(), "Warden");
        await loaded();
        stepTo("Resources");
        fireEvent.change(field("spinbutton", "Resource 1 level 4 maximum"), {
          target: { value: "4" },
        });
        mode("JSON");
        expect(JSON.parse(jsonText("Class JSON")).resources).toEqual([table("Ki", { 2: 2, 4: 4 })]);

        typeJson(
          "Class JSON",
          JSON.stringify({
            ...JSON.parse(jsonText("Class JSON")),
            resources: [table("Pool", { 1: 6 }, "none")],
          }),
        );
        mode("Step by step");
        stepTo("Resources");
        expect(field("textbox", "Resource 1 name")).toHaveValue("Pool");
        expect(field("spinbutton", "Resource 1 level 1 maximum")).toHaveValue(6);
        expect(field("combobox", "Resource 1 resets")).toHaveTextContent("Never");
      });

      it("removes a new class again when its resources fail to save", async () => {
        const stored = { ...warden, id: "c9" };
        const fetchMock = stubApi(
          { "PUT /api/homebrew/classes/c9/resources": { status: 500, body: { error: "down" } } },
          [{ status: 201, body: stored }, { status: 204 }],
        );
        renderPage("classes");

        addClass();
        stepTo("Resources");
        click("Add a resource");
        fireEvent.change(field("textbox", "Resource 1 name"), { target: { value: "Ki" } });
        click("Save");

        await waitFor(() =>
          expect(fetchMock).toHaveBeenCalledWith(
            "/api/homebrew/classes/c9",
            expect.objectContaining({ method: "DELETE" }),
          ),
        );
        expect(writesOf(fetchMock, "resources")[0]).toMatchObject({
          url: "/api/homebrew/classes/c9/resources",
          body: [table("Ki", {})],
        });
        expect(editor()).toBeInTheDocument();
      });

      it("refuses a name another resource holds, ignoring case, and says why", () => {
        stubApi({});
        renderPage("classes");

        addClass();
        stepTo("Resources");
        for (const [at, name] of [
          [1, "Ki"],
          [2, "KI"],
        ] as const) {
          click("Add a resource");
          fireEvent.change(field("textbox", `Resource ${at} name`), { target: { value: name } });
        }
        click("Save");

        expect(within(editor()).getByText("Two resources share a name")).toBeInTheDocument();
      });
    });

    it("holds a step while a field it shows has a problem, and shows it beside the field", () => {
      stubApi({});
      renderPage("classes");

      addClass();
      stepTo("Multiclassing");
      fireEvent.change(field("spinbutton", "Strength minimum"), { target: { value: "0" } });
      click("Next");
      expect(field("spinbutton", "Strength minimum")).toHaveAccessibleDescription(
        "STR minimum: a whole number from 1 to 30",
      );
      expect(within(editor()).getByRole("heading", { name: "Multiclassing" })).toBeInTheDocument();

      stepTo("Proficiencies");
      pickIn("Skills", "Granted as", "Choice from a list");
      click("Next");
      expect(
        group("Skills").getByLabelText("Granted as", { selector: FIELD_SELECTOR.combobox }),
      ).toHaveAccessibleDescription("Pick at least one to choose from");
      expect(within(editor()).getByRole("heading", { name: "Proficiencies" })).toBeInTheDocument();
    });

    it("shows a saved class's subclass level on reopening it", async () => {
      const warden = {
        id: "c1",
        name: "Warden",
        edition: "one",
        hitDie: 10,
        json: { ...CLASS_STARTERS[0].entry, source: "HB", subclassLevel: 3 },
        createdAt: CREATED_AT,
      };
      stubApi({ classes: [warden] });
      renderPage("classes");

      await editRow(classes(), "Warden");
      await loaded();
      expect(field("combobox", "Subclass at")).toHaveTextContent("Level 3");
    });

    it("holds Save on a new hit die chosen in the form while a character holds the class", async () => {
      const warden = {
        id: "c1",
        name: "Warden",
        edition: "one",
        hitDie: 10,
        json: { ...CLASS_STARTERS[0].entry, source: "HB" },
        createdAt: CREATED_AT,
      };
      const record = characterRecord("x1", "Vex");
      stubApi({
        classes: [warden],
        characters: [
          {
            ...record,
            definition: { ...record.definition, levels: [{ class: { homebrewId: "c1" } }] },
          },
        ],
      });
      renderPage("classes");

      await editRow(classes(), "Warden");
      await loaded();
      pick("Hit die", "d8");

      await waitFor(() =>
        expect(within(editor()).getByRole("button", { name: "Save" })).toHaveAttribute(
          "aria-disabled",
          "true",
        ),
      );
      fireEvent.click(within(editor()).getByRole("button", { name: "Why Save is unavailable" }));
      expect(within(editor()).getByRole("link", { name: "Vex" })).toHaveAttribute(
        "href",
        "/characters/x1",
      );
    });

    it("keeps every field the form has no control for through an edit", async () => {
      const json = {
        name: "Odd",
        source: "HB",
        page: 7,
        hd: { number: 1, faces: 10 },
        proficiency: ["str"],
        primaryAbility: [{ str: 13 }],
        classFeatures: ["Grove Ward|Odd|HB|1"],
        startingProficiencies: {
          armor: ["light", { proficiency: "medium", optional: true }],
          weapons: ["simple"],
          toolProficiencies: [{ "thieves' tools": true }],
        },
        startingEquipment: {
          default: ["A staff"],
          defaultData: [{ _: ["quarterstaff|phb"] }],
          goldAlternative: "{@dice 4d4 × 10}",
        },
        multiclassing: { requirements: { or: [{ str: 13 }, { dex: 13 }] } },
      };
      const stored = {
        id: "c2",
        name: "Odd",
        edition: "one",
        hitDie: 10,
        json,
        createdAt: CREATED_AT,
      };
      const fetchMock = stubApi({ classes: [stored] }, [{ status: 200, body: stored }]);
      renderPage("classes");

      await editRow(classes(), "Odd");
      await loaded();
      expect(within(editor()).getByText(/primary ability in a shape/)).toBeInTheDocument();
      fireEvent.change(field("textbox", "Name"), { target: { value: "Odder" } });
      stepTo("Proficiencies");
      expect(
        within(editor()).getByText(/armor in a shape the form cannot show/),
      ).toBeInTheDocument();
      tick("Weapons", "Martial weapons");
      stepTo("Multiclassing");
      expect(within(editor()).getByText(/requirements as alternatives/)).toBeInTheDocument();
      pick("Spellcasting ability", "Wisdom");
      click("Save");

      const { source: _source, ...rest } = json;
      await waitFor(() =>
        expect(writesOf(fetchMock)).toEqual([
          {
            url: "/api/homebrew/classes/c2",
            method: "PUT",
            body: {
              ...rest,
              name: "Odder",
              startingProficiencies: {
                ...json.startingProficiencies,
                weapons: ["simple", "martial"],
              },
              spellcastingAbility: "wis",
              edition: "one",
            },
          },
        ]),
      );
    });
  });
});

describe("Homebrew subclasses", () => {
  const fighter = {
    name: "Fighter",
    source: "XPHB",
    edition: "one",
    hitDie: 10,
    json: { name: "Fighter", source: "XPHB" },
  };
  const hearth = {
    name: "Warden",
    edition: "one",
    hitDie: 10,
    json: { name: "Warden", source: "HB", hd: { number: 1, faces: 10 } },
  };
  const stored = {
    id: "s1",
    name: "Hearthkeeper",
    edition: "one",
    className: "Fighter",
    classSource: "XPHB",
    json: {
      name: "Hearthkeeper",
      source: "HB",
      shortName: "Hearthkeeper",
      className: "Fighter",
      classSource: "XPHB",
      entries: ["Guards the fire."],
    },
    createdAt: CREATED_AT,
  };
  const lists = {
    "catalog one": [fighter],
    classes: [{ ...hearth, id: "c1", createdAt: CREATED_AT }],
    subclasses: [stored],
  };
  const subclasses = () => screen.getByRole("region", { name: "Subclasses" });

  it("lists a subclass with its parent class", async () => {
    stubApi(lists);
    renderPage("subclasses");

    const row = await within(subclasses()).findByText("Hearthkeeper");
    expect(row).toBeInTheDocument();
    expect(within(subclasses()).getByText("Fighter")).toBeInTheDocument();
  });

  it("keeps each subclass's parent where a sheet's names read the list first", async () => {
    const fetchMock = stubApi(lists, [{ status: 200, body: stored }]);
    // Infinite staleTime keeps the names hook's parse in the cache when the page mounts.
    const cached = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: Number.POSITIVE_INFINITY } },
    });
    const names = renderHook(useHomebrewNames, {
      wrapper: ({ children }) => (
        <QueryClientProvider client={cached}>{children}</QueryClientProvider>
      ),
    });
    await waitFor(() => expect(names.result.current.get("s1")).toBe("Hearthkeeper"));
    names.unmount();
    renderPage("subclasses", cached);

    await editRow(subclasses(), "Hearthkeeper");
    await settled();
    expect(field("combobox", "Parent class")).toHaveTextContent("Fighter (XPHB)");
    click("Save");

    await waitFor(() => expect(writesOf(fetchMock)).toHaveLength(1));
    expect(writesOf(fetchMock)[0]?.body).toMatchObject({
      parent: { name: "Fighter", source: "XPHB" },
    });
  });

  it("creates a subclass of a catalog class, and of a homebrew class, from the form and from JSON", async () => {
    const fetchMock = stubApi(lists, [
      { status: 201, body: stored },
      { status: 201, body: stored },
    ]);
    renderPage("subclasses");

    fireEvent.click(within(subclasses()).getByRole("button", { name: "Add subclass" }));
    await settled();
    pick("Parent class", "Fighter (XPHB)");
    click("Save");
    await waitFor(() => expect(writesOf(fetchMock)).toHaveLength(1));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    fireEvent.click(within(subclasses()).getByRole("button", { name: "Add subclass" }));
    await settled();
    mode("JSON");
    expect(jsonText("Subclass JSON")).not.toContain("parent");
    typeJson(
      "Subclass JSON",
      JSON.stringify({ name: "Hearthkeeper", parent: { classId: "c1" }, entries: ["Fire."] }),
    );
    mode("Step by step");
    expect(field("combobox", "Parent class")).toHaveTextContent("Warden (Homebrew)");
    click("Save");

    await waitFor(() => expect(writesOf(fetchMock)).toHaveLength(2));
    const [catalog, homebrew] = writesOf(fetchMock);
    expect(catalog).toMatchObject({
      method: "POST",
      url: "/api/homebrew/subclasses",
      body: { parent: { name: "Fighter", source: "XPHB" }, edition: "one" },
    });
    expect(homebrew?.body).toMatchObject({ parent: { classId: "c1" }, edition: "one" });
  });

  it("states a subclass's option counts by level, saving them on the row", async () => {
    const fetchMock = stubApi({ ...lists, "feature-types": ["MV:B"] }, [
      { status: 201, body: stored },
    ]);
    renderPage("subclasses");

    fireEvent.click(within(subclasses()).getByRole("button", { name: "Add subclass" }));
    await settled();
    pick("Parent class", "Fighter (XPHB)");
    stepTo("Optional features");
    click("Add an option count");
    await settled();
    pick("Count 1 feature type", "Maneuver (Battle Master)");
    fireEvent.change(field("spinbutton", "Count 1 level 3 known"), { target: { value: "3" } });
    click("Save");

    await waitFor(() => expect(writesOf(fetchMock)).toHaveLength(1));
    expect(writesOf(fetchMock)[0]?.body.optionalfeatureProgression).toEqual([
      { featureType: ["MV:B"], progression: [0, 0, 3, ...Array<number>(17).fill(0)] },
    ]);
  });

  it("refuses a subclass without a parent class, naming the field", async () => {
    const fetchMock = stubApi(lists);
    renderPage("subclasses");

    fireEvent.click(within(subclasses()).getByRole("button", { name: "Add subclass" }));
    await settled();
    click("Save");

    expect(
      await within(editor()).findAllByText(/./, { selector: '[role="alert"]' }),
    ).not.toHaveLength(0);
    expect(field("combobox", "Parent class")).toHaveAttribute("aria-invalid", "true");
    expect(writesOf(fetchMock)).toEqual([]);
  });

  it("reopens a stored subclass on its parent with no features, and saves it without the stamped class fields", async () => {
    const fetchMock = stubApi(lists, [{ status: 200, body: stored }]);
    renderPage("subclasses");

    await editRow(subclasses(), "Hearthkeeper");
    await settled();
    expect(field("combobox", "Parent class")).toHaveTextContent("Fighter (XPHB)");
    mode("JSON");
    expect(JSON.parse(jsonText("Subclass JSON"))).toEqual({
      name: "Hearthkeeper",
      entries: ["Guards the fire."],
      parent: { name: "Fighter", source: "XPHB" },
      features: [],
    });
    click("Save");

    await waitFor(() => expect(writesOf(fetchMock, "features")).toHaveLength(1));
    expect(writesOf(fetchMock)[0]).toMatchObject({
      method: "PUT",
      url: "/api/homebrew/subclasses/s1",
      body: { parent: { name: "Fighter", source: "XPHB" }, edition: "one" },
    });
    expect(writesOf(fetchMock)[0]?.body).not.toHaveProperty("className");
    expect(writesOf(fetchMock)[0]?.body).not.toHaveProperty("features");
    expect(writesOf(fetchMock, "features")[0]).toMatchObject({
      url: "/api/homebrew/subclasses/s1/features",
      body: [],
    });
    expect(writesOf(fetchMock, "resources")).toEqual([]);
  });

  it("adds, edits and removes a subclass's features per level, saving them beside the row", async () => {
    const fetchMock = stubApi(
      {
        ...lists,
        "/api/homebrew/subclasses/s1/features": [
          { name: "Kindle", level: 3, entries: ["A spark."] },
          { name: "Hearth Ward", level: 7, entries: ["Warm."] },
        ],
      },
      [{ status: 200, body: stored }],
    );
    renderPage("subclasses");

    await editRow(subclasses(), "Hearthkeeper");
    await settled();
    stepTo("Features");
    expect(field("textbox", "Feature 1 name")).toHaveValue("Kindle");
    expect(field("spinbutton", "Feature 2 level")).toHaveValue(7);
    fireEvent.change(field("textbox", "Feature 2 rules text"), { target: { value: "Warmer." } });
    click("Remove Kindle");
    click("Add a feature");
    fireEvent.change(field("textbox", "Feature 2 name"), { target: { value: "Pyre" } });
    fireEvent.change(field("spinbutton", "Feature 2 level"), { target: { value: "15" } });
    fireEvent.change(field("textbox", "Feature 2 rules text"), { target: { value: "Burn." } });
    click("Save");

    await waitFor(() => expect(writesOf(fetchMock, "features")).toHaveLength(1));
    expect(writesOf(fetchMock, "features")[0]).toMatchObject({
      method: "PUT",
      url: "/api/homebrew/subclasses/s1/features",
      body: [
        { name: "Hearth Ward", level: 7, entries: ["Warmer."] },
        { name: "Pyre", level: 15, entries: ["Burn."] },
      ],
    });
    expect(writesOf(fetchMock)[0]?.body).not.toHaveProperty("features");
  });

  it("clears the parent when the edition changes, since a class belongs to one edition", async () => {
    stubApi(lists);
    renderPage("subclasses");

    await editRow(subclasses(), "Hearthkeeper");
    await settled();
    pick("Rules", "2014");
    expect(field("combobox", "Parent class")).not.toHaveTextContent("Fighter");
  });

  it("says why a save failed when the name is already used in the parent class", async () => {
    stubApi(lists, [
      {
        status: 409,
        body: { error: 'The homebrew subclass s1 is already named "Hearthkeeper"' },
      },
    ]);
    renderPage("subclasses");

    fireEvent.click(within(subclasses()).getByRole("button", { name: "Add subclass" }));
    await settled();
    pick("Parent class", "Fighter (XPHB)");
    click("Save");

    expect(await within(editor()).findByText(/^Save failed: .*already named/)).toBeInTheDocument();
  });

  describe("a held subclass's parent class", () => {
    const holder = (id: string, name: string) => {
      const record = characterRecord(id, name);
      return {
        ...record,
        definition: {
          ...record.definition,
          levels: [{ class: { name: "Fighter", source: "XPHB" }, subclass: { homebrewId: "s1" } }],
        },
      };
    };
    const save = () => within(editor()).getByRole("button", { name: "Save" });
    const note = () => within(editor()).queryByRole("button", { name: "Why Save is unavailable" });

    it("holds Save on a move to another class, naming and linking the character that holds it", async () => {
      const fetchMock = stubApi({ ...lists, characters: [holder("x1", "Vex")] });
      renderPage("subclasses");

      await editRow(subclasses(), "Hearthkeeper");
      await settled();
      pick("Parent class", "Warden (Homebrew)");
      await waitFor(() => expect(save()).toHaveAttribute("aria-disabled", "true"));
      fireEvent.click(save());
      fireEvent.click(note() as HTMLElement);

      expect(
        within(editor()).getByText(
          "Hearthkeeper is held by this character, so it stays a subclass of Fighter (XPHB). Keep Fighter (XPHB), or add a new subclass to the other class.",
        ),
      ).toBeVisible();
      expect(within(editor()).getByRole("link", { name: "Vex" })).toHaveAttribute(
        "href",
        "/characters/x1",
      );
      expect(writesOf(fetchMock)).toEqual([]);
    });

    it("leaves Save to a held subclass that keeps its class", async () => {
      const fetchMock = stubApi({ ...lists, characters: [holder("x1", "Vex")] }, [
        { status: 200, body: stored },
      ]);
      renderPage("subclasses");

      await editRow(subclasses(), "Hearthkeeper");
      await settled();
      fireEvent.change(field("textbox", "Name"), { target: { value: "Hearthwarden" } });

      expect(note()).toBeNull();
      fireEvent.click(save());
      await waitFor(() => expect(writesOf(fetchMock)).toHaveLength(1));
    });

    it("moves a subclass no character holds", async () => {
      const record = characterRecord("c", "Bram");
      const fetchMock = stubApi({ ...lists, characters: [record] }, [
        { status: 200, body: stored },
      ]);
      renderPage("subclasses");

      await editRow(subclasses(), "Hearthkeeper");
      await settled();
      pick("Parent class", "Warden (Homebrew)");
      await settled();

      expect(note()).toBeNull();
      fireEvent.click(save());
      await waitFor(() => expect(writesOf(fetchMock)).toHaveLength(1));
      expect(writesOf(fetchMock)[0]?.body).toMatchObject({ parent: { classId: "c1" } });
    });

    it("holds a move while the characters cannot be read, naming the class it keeps", async () => {
      const fetchMock = stubApi(lists);
      const answer = fetchMock.getMockImplementation() as NonNullable<
        ReturnType<typeof fetchMock.getMockImplementation>
      >;
      fetchMock.mockImplementation(async (input, init) =>
        String(input) === "/api/characters" ? json(500, { error: "down" }) : answer(input, init),
      );
      const client = renderPage("subclasses");

      await editRow(subclasses(), "Hearthkeeper");
      await settled();
      pick("Parent class", "Warden (Homebrew)");
      await waitFor(() => expect(client.getQueryState(charactersKey)?.status).toBe("error"));
      fireEvent.click(save());
      fireEvent.click(note() as HTMLElement);

      expect(
        within(editor()).getByText(
          "Couldn't check which characters hold this subclass, so Save waits until they are checked. A held subclass keeps its parent class, Fighter (XPHB).",
        ),
      ).toBeVisible();
      expect(writesOf(fetchMock)).toEqual([]);
    });

    it("holds Save on the holders a refusal names that the list missed", async () => {
      const error =
        "Hearthkeeper is held by Vex, so it stays a subclass of Fighter (XPHB). Keep Fighter (XPHB), or add a new subclass to the other class.";
      const fetchMock = stubApi({ ...lists, characters: [characterRecord("c", "Bram")] }, [
        { status: 409, body: { error, characters: [{ id: "x1", name: "Vex" }] } },
      ]);
      renderPage("subclasses");

      await editRow(subclasses(), "Hearthkeeper");
      await settled();
      pick("Parent class", "Warden (Homebrew)");
      await settled();
      fireEvent.click(save());

      expect(await within(editor()).findByRole("alert")).toHaveTextContent(`Save failed: ${error}`);
      expect(save()).toHaveAttribute("aria-disabled", "true");
      fireEvent.click(note() as HTMLElement);
      expect(within(editor()).getByRole("link", { name: "Vex" })).toHaveAttribute(
        "href",
        "/characters/x1",
      );
      expect(writesOf(fetchMock)).toHaveLength(1);
    });
  });

  it("deletes a subclass, and shows the reason where the API refuses", async () => {
    const fetchMock = stubApi(lists, [
      { status: 409, body: { error: "A character holds this subclass" } },
      { status: 204 },
    ]);
    renderPage("subclasses");

    fireEvent.click(
      await within(subclasses()).findByRole("button", { name: "Delete Hearthkeeper" }),
    );
    const dialog = screen.getByRole("dialog", { name: "Delete Hearthkeeper?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
    expect(await within(dialog).findByText(/A character holds this subclass/)).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(writesOf(fetchMock).map(({ method, url }) => `${method} ${url}`)).toEqual([
      "DELETE /api/homebrew/subclasses/s1",
      "DELETE /api/homebrew/subclasses/s1",
    ]);
  });
});

describe("Homebrew subraces", () => {
  const elf = {
    name: "Elf",
    source: "XPHB",
    edition: "one",
    json: { name: "Elf", source: "XPHB" },
  };
  const kin = {
    id: "r1",
    name: "Hearthkin",
    edition: "one",
    json: { name: "Hearthkin", source: "HB" },
    createdAt: CREATED_AT,
  };
  const stored = {
    id: "u1",
    name: "Moonlit",
    edition: "one",
    raceName: "Elf",
    raceSource: "XPHB",
    json: { name: "Moonlit", source: "HB", entries: ["Silver-eyed."] },
    createdAt: CREATED_AT,
  };
  const lists = { "races one": [elf], races: [kin], subraces: [stored] };
  const subraces = () => screen.getByRole("region", { name: "Subraces" });

  it("lists a subrace with its parent race", async () => {
    stubApi(lists);
    renderPage("subraces");

    expect(await within(subraces()).findByText("Moonlit")).toBeInTheDocument();
    expect(within(subraces()).getByText("Elf")).toBeInTheDocument();
  });

  it("creates a subrace of a catalog race, and of a homebrew race, from the form and from JSON", async () => {
    const fetchMock = stubApi(lists, [
      { status: 201, body: stored },
      { status: 201, body: stored },
    ]);
    renderPage("subraces");

    fireEvent.click(within(subraces()).getByRole("button", { name: "Add subrace" }));
    await settled();
    pick("Parent race", "Elf (XPHB)");
    click("Save");
    await waitFor(() => expect(writesOf(fetchMock)).toHaveLength(1));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    fireEvent.click(within(subraces()).getByRole("button", { name: "Add subrace" }));
    await settled();
    mode("JSON");
    expect(jsonText("Subrace JSON")).not.toContain("parent");
    typeJson(
      "Subrace JSON",
      JSON.stringify({ name: "Moonlit", parent: { raceId: "r1" }, entries: ["Fire."] }),
    );
    mode("Step by step");
    expect(field("combobox", "Parent race")).toHaveTextContent("Hearthkin (Homebrew)");
    click("Save");

    await waitFor(() => expect(writesOf(fetchMock)).toHaveLength(2));
    const [catalog, homebrew] = writesOf(fetchMock);
    expect(catalog).toMatchObject({
      method: "POST",
      url: "/api/homebrew/subraces",
      body: { parent: { name: "Elf", source: "XPHB" }, edition: "one" },
    });
    expect(homebrew?.body).toMatchObject({ parent: { raceId: "r1" }, edition: "one" });
  });

  it("refuses a subrace without a parent race, naming the field", async () => {
    const fetchMock = stubApi(lists);
    renderPage("subraces");

    fireEvent.click(within(subraces()).getByRole("button", { name: "Add subrace" }));
    await settled();
    click("Save");

    expect(
      await within(editor()).findAllByText(/./, { selector: '[role="alert"]' }),
    ).not.toHaveLength(0);
    expect(field("combobox", "Parent race")).toHaveAttribute("aria-invalid", "true");
    expect(writesOf(fetchMock)).toEqual([]);
  });

  it("reopens a stored subrace on its parent, and saves it back", async () => {
    const fetchMock = stubApi(lists, [{ status: 200, body: stored }]);
    renderPage("subraces");

    await editRow(subraces(), "Moonlit");
    await settled();
    expect(field("combobox", "Parent race")).toHaveTextContent("Elf (XPHB)");
    mode("JSON");
    expect(JSON.parse(jsonText("Subrace JSON"))).toEqual({
      name: "Moonlit",
      entries: ["Silver-eyed."],
      parent: { name: "Elf", source: "XPHB" },
    });
    click("Save");

    await waitFor(() => expect(writesOf(fetchMock)).toHaveLength(1));
    expect(writesOf(fetchMock)[0]).toMatchObject({
      method: "PUT",
      url: "/api/homebrew/subraces/u1",
      body: { parent: { name: "Elf", source: "XPHB" }, edition: "one" },
    });
  });

  it("clears the parent when the edition changes, since a race belongs to one edition", async () => {
    stubApi(lists);
    renderPage("subraces");

    await editRow(subraces(), "Moonlit");
    await settled();
    pick("Rules", "2014");
    expect(field("combobox", "Parent race")).not.toHaveTextContent("Elf");
  });

  it("says why a save failed when the name is already used in the parent race", async () => {
    stubApi(lists, [
      { status: 409, body: { error: 'The homebrew subrace u1 is already named "Moonlit"' } },
    ]);
    renderPage("subraces");

    fireEvent.click(within(subraces()).getByRole("button", { name: "Add subrace" }));
    await settled();
    pick("Parent race", "Elf (XPHB)");
    click("Save");

    expect(await within(editor()).findByText(/^Save failed: .*already named/)).toBeInTheDocument();
  });

  it("deletes a subrace, and shows the reason where the API refuses", async () => {
    const fetchMock = stubApi(lists, [
      { status: 409, body: { error: "A character holds this subrace" } },
      { status: 204 },
    ]);
    renderPage("subraces");

    fireEvent.click(await within(subraces()).findByRole("button", { name: "Delete Moonlit" }));
    const dialog = screen.getByRole("dialog", { name: "Delete Moonlit?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
    expect(await within(dialog).findByText(/A character holds this subrace/)).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(writesOf(fetchMock).map(({ method, url }) => `${method} ${url}`)).toEqual([
      "DELETE /api/homebrew/subraces/u1",
      "DELETE /api/homebrew/subraces/u1",
    ]);
  });
});

describe("Homebrew deities", () => {
  const stored = {
    id: "d1",
    name: "Hestrel",
    pantheon: "Hearthlands",
    json: {
      name: "Hestrel",
      source: "HB",
      pantheon: "Hearthlands",
      alignment: ["N", "G"],
      domains: ["Life"],
      entries: ["Keeper of the flame."],
    },
    createdAt: CREATED_AT,
  };
  const lists = { deities: [stored] };
  const deities = () => screen.getByRole("region", { name: "Deities" });

  it("lists a deity with its pantheon, alignment and domains, and no edition", async () => {
    stubApi(lists);
    renderPage("deities");

    expect(await within(deities()).findByText("Hestrel")).toBeInTheDocument();
    expect(within(deities()).getByText("Hearthlands")).toBeInTheDocument();
    expect(within(deities()).getByText("Neutral Good")).toBeInTheDocument();
    expect(within(deities()).getByText("Life")).toBeInTheDocument();
    expect(within(deities()).queryByText(/rules/)).toBeNull();
  });

  it("creates a deity from the form, without an edition or a Rules control", async () => {
    const fetchMock = stubApi(lists, [{ status: 201, body: stored }]);
    renderPage("deities");

    fireEvent.click(within(deities()).getByRole("button", { name: "Add deity" }));
    await settled();
    expect(within(editor()).queryByLabelText("Rules")).toBeNull();
    fireEvent.change(field("textbox", "Name"), { target: { value: "Orrin" } });
    fireEvent.change(field("textbox", "Pantheon"), { target: { value: "Tidewatch" } });
    stepTo("Alignment");
    fireEvent.change(field("textbox", "Domains"), { target: { value: "Tempest, Sea ," } });
    click("Save");

    await waitFor(() => expect(writesOf(fetchMock)).toHaveLength(1));
    const [write] = writesOf(fetchMock);
    expect(write).toMatchObject({
      method: "POST",
      url: "/api/homebrew/deities",
      body: { name: "Orrin", pantheon: "Tidewatch", domains: ["Tempest", "Sea"] },
    });
    expect(write?.body).not.toHaveProperty("edition");
  });

  it("shows the form's changes in JSON mode and JSON's in the form", async () => {
    stubApi(lists);
    renderPage("deities");

    await editRow(deities(), "Hestrel");
    await settled();
    fireEvent.change(field("textbox", "Name"), { target: { value: "Hestrelle" } });
    mode("JSON");
    expect(JSON.parse(jsonText("Deity JSON"))).toMatchObject({
      name: "Hestrelle",
      pantheon: "Hearthlands",
      alignment: ["N", "G"],
    });
    typeJson(
      "Deity JSON",
      JSON.stringify({ name: "Hestrelle", pantheon: "Embers", domains: ["Light"] }),
    );
    mode("Step by step");
    expect(field("textbox", "Pantheon")).toHaveValue("Embers");
  });

  it("refuses a deity without a pantheon, naming the field", async () => {
    const fetchMock = stubApi(lists);
    renderPage("deities");

    fireEvent.click(within(deities()).getByRole("button", { name: "Add deity" }));
    await settled();
    fireEvent.change(field("textbox", "Pantheon"), { target: { value: "" } });
    click("Save");

    expect(field("textbox", "Pantheon")).toHaveAttribute("aria-invalid", "true");
    expect(writesOf(fetchMock)).toEqual([]);
  });

  it("reopens a stored deity and saves it back without an edition", async () => {
    const fetchMock = stubApi(lists, [{ status: 200, body: stored }]);
    renderPage("deities");

    await editRow(deities(), "Hestrel");
    await settled();
    expect(field("textbox", "Pantheon")).toHaveValue("Hearthlands");
    click("Save");

    await waitFor(() => expect(writesOf(fetchMock)).toHaveLength(1));
    const [write] = writesOf(fetchMock);
    expect(write).toMatchObject({
      method: "PUT",
      url: "/api/homebrew/deities/d1",
      body: { name: "Hestrel", pantheon: "Hearthlands", alignment: ["N", "G"] },
    });
    expect(write?.body).not.toHaveProperty("edition");
  });

  it("says why a save failed when the name is used in the pantheon", async () => {
    stubApi(lists, [
      {
        status: 409,
        body: {
          error: 'The homebrew deity d1 is already named "Orrin" in the Tidewatch pantheon',
        },
      },
    ]);
    renderPage("deities");

    fireEvent.click(within(deities()).getByRole("button", { name: "Add deity" }));
    await settled();
    click("Save");

    expect(await within(editor()).findByText(/^Save failed: .*already named/)).toBeInTheDocument();
  });

  it("names the characters holding a deity when a rename is refused", async () => {
    stubApi(lists, [
      {
        status: 409,
        body: {
          error: "This deity is held by Vex, Ash and its name or pantheon cannot be changed",
          characters: [
            { id: "c1", name: "Vex" },
            { id: "c2", name: "Ash" },
          ],
        },
      },
    ]);
    renderPage("deities");

    await editRow(deities(), "Hestrel");
    await settled();
    fireEvent.change(field("textbox", "Name"), { target: { value: "Hestrelle" } });
    click("Save");

    expect(
      await within(editor()).findByText(/held by Vex, Ash and its name or pantheon/),
    ).toBeInTheDocument();
  });

  it("lists the characters holding a deity and deletes nothing, then deletes once free", async () => {
    const fetchMock = stubApi(lists, [
      {
        status: 409,
        body: {
          error: "deity is referenced by characters and cannot be deleted",
          characters: [
            { id: "c1", name: "Vex" },
            { id: "c2", name: "Ash" },
          ],
        },
      },
      { status: 204 },
    ]);
    renderPage("deities");

    fireEvent.click(await within(deities()).findByRole("button", { name: "Delete Hestrel" }));
    const dialog = screen.getByRole("dialog", { name: "Delete Hestrel?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
    expect(await within(dialog).findByRole("link", { name: "Vex" })).toHaveAttribute(
      "href",
      "/characters/c1",
    );
    expect(within(dialog).getByRole("link", { name: "Ash" })).toBeInTheDocument();
    expect(writesOf(fetchMock)).toHaveLength(1);
    expect(deities()).toHaveTextContent("Hestrel");
  });

  it("deletes a deity no character holds", async () => {
    const fetchMock = stubApi(lists, [{ status: 204 }]);
    renderPage("deities");

    fireEvent.click(await within(deities()).findByRole("button", { name: "Delete Hestrel" }));
    const dialog = screen.getByRole("dialog", { name: "Delete Hestrel?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(writesOf(fetchMock)).toEqual([
      { url: "/api/homebrew/deities/d1", method: "DELETE", body: undefined },
    ]);
  });
});

describe("Homebrew optional features", () => {
  const stored = {
    id: "o1",
    name: "Ember Sight",
    edition: "one",
    json: {
      name: "Ember Sight",
      source: "HB",
      featureType: ["EI", "XYZ"],
      prerequisite: [{ level: 5, pact: "Blade" }],
      entries: ["You see through smoke."],
    },
    createdAt: CREATED_AT,
  };
  const lists = { "optional-features": [stored] };
  const features = () => screen.getByRole("region", { name: "Optional features" });

  it("lists a feature with a chip per feature type", async () => {
    stubApi(lists);
    renderPage("optional-features");

    expect(await within(features()).findByText("Ember Sight")).toBeInTheDocument();
    expect(within(features()).getByText("Eldritch Invocation")).toBeInTheDocument();
    expect(within(features()).getByText("XYZ")).toBeInTheDocument();
  });

  it("creates a feature with a catalog type, a typed new type and a prerequisite", async () => {
    const fetchMock = stubApi(lists, [{ status: 201, body: stored }]);
    renderPage("optional-features");

    fireEvent.click(within(features()).getByRole("button", { name: "Add optional feature" }));
    await settled();
    fireEvent.change(field("textbox", "Name"), { target: { value: "Cinder Step" } });
    fireEvent.change(field("textbox", "New feature type"), { target: { value: "QQ" } });
    click("Add feature type");
    stepTo("Prerequisites");
    fireEvent.change(field("spinbutton", "Level"), { target: { value: "7" } });
    click("Save");

    await waitFor(() => expect(writesOf(fetchMock)).toHaveLength(1));
    expect(writesOf(fetchMock)[0]).toMatchObject({
      method: "POST",
      url: "/api/homebrew/optional-features",
      body: {
        name: "Cinder Step",
        edition: "one",
        featureType: ["EI", "QQ"],
        prerequisite: [{ level: { level: 7, class: { name: "Warlock" } } }],
      },
    });
  });

  it("offers the listed feature types, labelled where the app has a name, and keeps one the list lacks", async () => {
    stubApi({ ...lists, "feature-types": ["EI", "MM", "RP"] });
    renderPage("optional-features");

    await editRow(features(), "Ember Sight");
    await settled();
    fireEvent.click(within(editor()).getByRole("button", { name: /^Feature types/ }));

    const boxes = (name: string) => within(editor()).getByRole("checkbox", { name });
    expect(boxes("Metamagic")).not.toBeChecked();
    expect(boxes("RP")).not.toBeChecked();
    expect(boxes("Eldritch Invocation")).toBeChecked();
    expect(boxes("XYZ")).toBeChecked();
    expect(within(editor()).queryByRole("checkbox", { name: "Pact Boon" })).toBeNull();
  });

  it("says the feature type list did not load, and still takes a typed code", async () => {
    stubApi({ ...lists, "feature-types failed": true });
    renderPage("optional-features");

    await editRow(features(), "Ember Sight");
    await settled();

    expect(await within(editor()).findByText(/feature type list did not load/)).toBeInTheDocument();
    expect(within(editor()).getByRole("button", { name: "Add feature type" })).toBeInTheDocument();
  });

  it("keeps a prerequisite class's source when its level is edited", async () => {
    const withClass = {
      ...stored,
      json: {
        ...stored.json,
        prerequisite: [{ level: { level: 5, class: { name: "Warlock", source: "XPHB" } } }],
      },
    };
    const fetchMock = stubApi({ "optional-features": [withClass] }, [
      { status: 200, body: withClass },
    ]);
    renderPage("optional-features");

    await editRow(features(), "Ember Sight");
    await settled();
    stepTo("Prerequisites");
    fireEvent.change(field("spinbutton", "Level"), { target: { value: "9" } });
    click("Save");

    await waitFor(() => expect(writesOf(fetchMock)).toHaveLength(1));
    expect(writesOf(fetchMock)[0]?.body).toMatchObject({
      prerequisite: [{ level: { level: 9, class: { name: "Warlock", source: "XPHB" } } }],
    });
  });

  it("shows the remaining prerequisite's spells after another is removed", async () => {
    const two = {
      ...stored,
      json: {
        ...stored.json,
        prerequisite: [{ spell: ["hex"] }, { spell: ["eldritch blast#c"] }],
      },
    };
    stubApi({ "optional-features": [two] });
    renderPage("optional-features");

    await editRow(features(), "Ember Sight");
    await settled();
    stepTo("Prerequisites");
    click("Remove prerequisite 1");

    expect(field("textbox", "Spells known")).toHaveValue("eldritch blast#c");
  });

  it("shows the form's changes in JSON mode and JSON's in the form", async () => {
    stubApi(lists);
    renderPage("optional-features");

    await editRow(features(), "Ember Sight");
    await settled();
    fireEvent.change(field("textbox", "Name"), { target: { value: "Ember Gaze" } });
    mode("JSON");
    expect(JSON.parse(jsonText("Optional feature JSON"))).toMatchObject({
      name: "Ember Gaze",
      featureType: ["EI", "XYZ"],
    });
    typeJson(
      "Optional feature JSON",
      JSON.stringify({ name: "Ember Gaze", featureType: ["MM"], entries: ["Text."] }),
    );
    mode("Step by step");
    expect(field("textbox", "Name")).toHaveValue("Ember Gaze");
  });

  it("refuses a repeated feature type, naming the field", async () => {
    const fetchMock = stubApi(lists);
    renderPage("optional-features");

    await editRow(features(), "Ember Sight");
    await settled();
    mode("JSON");
    typeJson(
      "Optional feature JSON",
      JSON.stringify({ name: "Ember Sight", featureType: ["EI", "EI"] }),
    );
    mode("Step by step");
    click("Save");

    expect(await within(editor()).findByText(/repeats/)).toBeInTheDocument();
    expect(writesOf(fetchMock)).toEqual([]);
  });

  it("says why a save failed when the name is used in a feature type", async () => {
    stubApi(lists, [
      {
        status: 409,
        body: { error: 'The homebrew optional feature o2 is already named "Ember Sight"' },
      },
    ]);
    renderPage("optional-features");

    await editRow(features(), "Ember Sight");
    await settled();
    click("Save");

    expect(await within(editor()).findByText(/^Save failed: .*already named/)).toBeInTheDocument();
  });

  it("lists the characters holding a feature and deletes nothing", async () => {
    const fetchMock = stubApi(lists, [
      {
        status: 409,
        body: {
          error: "This optional feature is held by Vex",
          characters: [{ id: "c1", name: "Vex" }],
        },
      },
    ]);
    renderPage("optional-features");

    fireEvent.click(await within(features()).findByRole("button", { name: "Delete Ember Sight" }));
    const dialog = screen.getByRole("dialog", { name: "Delete Ember Sight?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));

    expect(await within(dialog).findByRole("link", { name: "Vex" })).toHaveAttribute(
      "href",
      "/characters/c1",
    );
    expect(writesOf(fetchMock)).toHaveLength(1);
    expect(features()).toHaveTextContent("Ember Sight");
  });

  it("lists a deleted optional feature and restores it", async () => {
    const fetchMock = stubApi(
      {
        history: {
          reversible: [],
          deleted: [
            {
              collection: "optional-features",
              id: "o9",
              name: "Ember Sight",
              edition: "one",
              deletedAt: CREATED_AT,
            },
          ],
        },
      },
      [{ status: 204 }],
    );
    renderPage("deleted");

    const section = screen.getByRole("region", { name: "Recently deleted" });
    expect(await within(section).findByText("Ember Sight")).toBeVisible();
    fireEvent.click(within(section).getByRole("button", { name: "Restore Ember Sight" }));

    await waitFor(() =>
      expect(writesOf(fetchMock)).toEqual([
        { url: "/api/homebrew/optional-features/o9/restore", method: "POST", body: undefined },
      ]),
    );
  });
});

describe("Homebrew monsters", () => {
  const stored = {
    id: "m1",
    name: "Cinder Hound",
    edition: "one",
    json: {
      name: "Cinder Hound",
      source: "HB",
      size: ["M"],
      type: "monstrosity",
      ac: [{ ac: 13, from: ["natural armor"] }],
      hp: { average: 22, formula: "4d8 + 4" },
      speed: { walk: 40 },
      str: 14,
      dex: 14,
      con: 12,
      int: 3,
      wis: 12,
      cha: 6,
      cr: "1",
    },
    createdAt: CREATED_AT,
  };
  const lists = { monsters: [stored] };
  const monsters = () => screen.getByRole("region", { name: "Monsters" });

  it("lists a monster with its type and challenge rating", async () => {
    stubApi(lists);
    renderPage("monsters");

    expect(await within(monsters()).findByText("Cinder Hound")).toBeInTheDocument();
    expect(within(monsters()).getByText("Monstrosity")).toBeInTheDocument();
    expect(within(monsters()).getByText("CR 1")).toBeInTheDocument();
  });

  it("creates a monster from the starter, edited in the form", async () => {
    const fetchMock = stubApi(lists, [{ status: 201, body: stored }]);
    renderPage("monsters");

    fireEvent.click(within(monsters()).getByRole("button", { name: "Add monster" }));
    await settled();
    fireEvent.change(field("textbox", "Name"), { target: { value: "Ash Hound" } });
    pick("Challenge rating", "1/2");
    fireEvent.change(field("spinbutton", "Armor class"), { target: { value: "15" } });
    fireEvent.change(field("spinbutton", "Flying (ft.)"), { target: { value: "30" } });
    stepTo("Ability scores");
    fireEvent.change(field("spinbutton", "Strength"), { target: { value: "18" } });
    click("Save");

    await waitFor(() => expect(writesOf(fetchMock)).toHaveLength(1));
    expect(writesOf(fetchMock)[0]).toMatchObject({
      method: "POST",
      url: "/api/homebrew/monsters",
      body: {
        name: "Ash Hound",
        edition: "one",
        cr: "1/2",
        ac: [15],
        speed: { walk: 40, fly: 30 },
        str: 18,
      },
    });
  });

  it("keeps a stated armor source when the number is edited", async () => {
    const fetchMock = stubApi(lists, [{ status: 200, body: stored }]);
    renderPage("monsters");

    await editRow(monsters(), "Cinder Hound");
    await settled();
    fireEvent.change(field("spinbutton", "Armor class"), { target: { value: "14" } });
    click("Save");

    await waitFor(() => expect(writesOf(fetchMock)).toHaveLength(1));
    expect(writesOf(fetchMock)[0]).toMatchObject({
      method: "PUT",
      url: "/api/homebrew/monsters/m1",
      body: { ac: [{ ac: 14, from: ["natural armor"] }] },
    });
  });

  it("shows the form's changes in JSON mode and JSON's in the form", async () => {
    stubApi(lists);
    renderPage("monsters");

    await editRow(monsters(), "Cinder Hound");
    await settled();
    fireEvent.change(field("textbox", "Name"), { target: { value: "Ember Hound" } });
    mode("JSON");
    expect(JSON.parse(jsonText("Monster JSON"))).toMatchObject({ name: "Ember Hound", cr: "1" });
    typeJson(
      "Monster JSON",
      JSON.stringify({ ...stored.json, name: "Ember Hound", hp: { average: 40 } }),
    );
    mode("Step by step");
    expect(field("spinbutton", "Hit points")).toHaveValue(40);
  });

  describe("alignment, senses, languages, type tags and extra armor classes", () => {
    const full = {
      ...stored,
      json: {
        ...stored.json,
        type: { type: "humanoid", tags: ["goblinoid"] },
        alignment: ["NX", "E"],
        ac: [
          { ac: 13, from: ["natural armor"] },
          { ac: 17, from: ["mage armor"] },
        ],
        senses: ["darkvision 60 ft."],
        languages: ["Common", "Goblin"],
        trait: [{ name: "Nimble", entries: ["Moves well."] }],
      },
    };
    const openFull = async (writes: Parameters<typeof stubApi>[1] = []) => {
      const fetchMock = stubApi({ monsters: [full] }, writes);
      renderPage("monsters");
      await editRow(monsters(), "Cinder Hound");
      await settled();
      return fetchMock;
    };

    it("saves a stored monster untouched", async () => {
      const fetchMock = await openFull([{ status: 200, body: full }]);
      click("Save");

      await waitFor(() => expect(writesOf(fetchMock)).toHaveLength(1));
      const { source: _source, ...sent } = full.json;
      expect(writesOf(fetchMock)[0]).toMatchObject({ body: { ...sent, edition: "one" } });
    });

    it("sets alignment and tags, and JSON mode shows them", async () => {
      await openFull();
      pick("Alignment", "Chaotic evil");
      click("Add a type tag");
      fireEvent.change(field("textbox", "Type tag 2"), { target: { value: "orc" } });
      click("Remove type tag 1");
      mode("JSON");

      expect(JSON.parse(jsonText("Monster JSON"))).toMatchObject({
        alignment: ["C", "E"],
        type: { type: "humanoid", tags: ["orc"] },
      });
    });

    it("clears the alignment", async () => {
      await openFull();
      pick("Alignment", "None");
      mode("JSON");

      expect(JSON.parse(jsonText("Monster JSON"))).not.toHaveProperty("alignment");
    });

    it("edits senses and languages", async () => {
      await openFull();
      stepTo("Senses and languages");
      fireEvent.change(field("textbox", "Senses 1"), { target: { value: "blindsight 30 ft." } });
      click("Add a language");
      fireEvent.change(field("textbox", "Languages 3"), { target: { value: "Worg" } });
      click("Remove language 1");
      mode("JSON");

      expect(JSON.parse(jsonText("Monster JSON"))).toMatchObject({
        senses: ["blindsight 30 ft."],
        languages: ["Goblin", "Worg"],
      });
    });

    it("edits and removes an extra armor class", async () => {
      await openFull();
      fireEvent.change(field("spinbutton", "Armor class 2"), { target: { value: "18" } });
      fireEvent.change(field("textbox", "Armor class 2 source"), { target: { value: "" } });
      click("Add an armor class");
      fireEvent.change(field("spinbutton", "Armor class 3"), { target: { value: "11" } });
      mode("JSON");

      expect(JSON.parse(jsonText("Monster JSON")).ac).toEqual([
        { ac: 13, from: ["natural armor"] },
        18,
        11,
      ]);
    });

    it("shows a change made in JSON in the form", async () => {
      await openFull();
      mode("JSON");
      typeJson(
        "Monster JSON",
        JSON.stringify({ ...full.json, alignment: ["U"], languages: ["Draconic"] }),
      );
      mode("Step by step");

      expect(field("combobox", "Alignment")).toHaveTextContent("Unaligned");
      stepTo("Senses and languages");
      expect(field("textbox", "Languages 1")).toHaveValue("Draconic");
    });

    describe("prefixed type tags and a swarm size", () => {
      const swarm = {
        ...full,
        json: {
          ...full.json,
          type: {
            type: "humanoid",
            swarmSize: "T",
            tags: ["goblinoid", { tag: "dwarf", prefix: "shield" }, "orc"],
          },
        },
      };
      const openSwarm = async (writes: Parameters<typeof stubApi>[1] = []) => {
        const fetchMock = stubApi({ monsters: [swarm] }, writes);
        renderPage("monsters");
        await editRow(monsters(), "Cinder Hound");
        await settled();
        return fetchMock;
      };

      it("shows them in the form with no note, and saves them untouched", async () => {
        const fetchMock = await openSwarm([{ status: 200, body: swarm }]);

        expect(field("combobox", "Swarm size")).toHaveTextContent("Tiny");
        expect(field("textbox", "Type tag 2")).toHaveValue("dwarf");
        expect(field("textbox", "Type tag 2 prefix")).toHaveValue("shield");
        expect(field("textbox", "Type tag 3")).toHaveValue("orc");
        expect(within(editor()).queryByText(/Edit th(ose|at) in JSON/)).not.toBeInTheDocument();
        click("Save");

        await waitFor(() => expect(writesOf(fetchMock)).toHaveLength(1));
        const { source: _source, ...sent } = swarm.json;
        expect(writesOf(fetchMock)[0]).toMatchObject({ body: { ...sent, edition: "one" } });
      });

      it("edits them in place, and JSON mode and the preview show the change", async () => {
        await openSwarm();
        fireEvent.change(field("textbox", "Type tag 2 prefix"), { target: { value: "hill" } });
        fireEvent.change(field("textbox", "Type tag 1 prefix"), { target: { value: "red" } });
        fireEvent.change(field("textbox", "Type tag 3"), { target: { value: "orcs" } });
        pick("Swarm size", "Small");
        mode("JSON");

        expect(JSON.parse(jsonText("Monster JSON")).type).toEqual({
          type: "humanoid",
          swarmSize: "S",
          tags: [{ tag: "goblinoid", prefix: "red" }, { tag: "dwarf", prefix: "hill" }, "orcs"],
        });
        mode("Preview");
        expect(
          within(editor()).getByText(
            /^Medium swarm of Small humanoids \(red goblinoid, hill dwarf, orcs\)/,
          ),
        ).toBeInTheDocument();
      });

      it("clears the swarm size and a prefix", async () => {
        await openSwarm();
        pick("Swarm size", "None");
        fireEvent.change(field("textbox", "Type tag 2 prefix"), { target: { value: "" } });
        mode("JSON");

        expect(JSON.parse(jsonText("Monster JSON")).type).toEqual({
          type: "humanoid",
          tags: ["goblinoid", "dwarf", "orc"],
        });
      });

      it("shows a change made in JSON in the form", async () => {
        await openSwarm();
        mode("JSON");
        typeJson(
          "Monster JSON",
          JSON.stringify({
            ...swarm.json,
            type: { type: "beast", swarmSize: "M", tags: [{ tag: "elf", prefix: "wood" }] },
          }),
        );
        mode("Step by step");

        expect(field("combobox", "Swarm size")).toHaveTextContent("Medium");
        expect(field("textbox", "Type tag 1")).toHaveValue("elf");
        expect(field("textbox", "Type tag 1 prefix")).toHaveValue("wood");
      });

      it("notes a prefix the stat block hides", async () => {
        const hidden = {
          ...swarm,
          json: {
            ...swarm.json,
            type: {
              type: "humanoid",
              tags: [{ tag: "dwarf", prefix: "hill", prefixHidden: true }],
            },
          },
        };
        stubApi({ monsters: [hidden] });
        renderPage("monsters");
        await editRow(monsters(), "Cinder Hound");
        await settled();

        expect(field("textbox", "Type tag 1 prefix")).toHaveValue("hill");
        expect(within(editor()).getByText(/marks its prefix hidden/)).toBeInTheDocument();
      });

      it("leaves a choice of types to JSON with its note", async () => {
        const choice = {
          ...swarm,
          json: { ...swarm.json, type: { type: { choose: ["beast", "fey"] } } },
        };
        stubApi({ monsters: [choice] });
        renderPage("monsters");
        await editRow(monsters(), "Cinder Hound");
        await settled();

        expect(within(editor()).getByText(/a choice of types/)).toBeInTheDocument();
      });
    });

    describe("a range, a chance, a prefix and prose", () => {
      const choice = {
        ...full,
        json: {
          ...full.json,
          alignmentPrefix: "typically ",
          alignment: [
            { alignment: ["C", "G"], chance: 75, note: "when calm" },
            { alignment: ["N", "E"], chance: 25 },
          ],
        },
      };
      const openChoice = async (writes: Parameters<typeof stubApi>[1] = []) => {
        const fetchMock = stubApi({ monsters: [choice] }, writes);
        renderPage("monsters");
        await editRow(monsters(), "Cinder Hound");
        await settled();
        return fetchMock;
      };

      it("shows them in the form with no note, and saves them untouched", async () => {
        const fetchMock = await openChoice([{ status: 200, body: choice }]);

        expect(field("combobox", "Alignment")).toHaveTextContent("Chaotic good");
        expect(field("spinbutton", "Alignment chance (%)")).toHaveValue(75);
        expect(field("textbox", "Alignment note")).toHaveValue("when calm");
        expect(field("combobox", "Alignment 2")).toHaveTextContent("Neutral evil");
        expect(field("textbox", "Alignment prefix")).toHaveValue("typically");
        expect(within(editor()).queryByText(/cannot show/)).not.toBeInTheDocument();
        click("Save");

        await waitFor(() => expect(writesOf(fetchMock)).toHaveLength(1));
        const { source: _source, ...sent } = choice.json;
        expect(writesOf(fetchMock)[0]).toMatchObject({ body: { ...sent, edition: "one" } });
      });

      it("edits them, and JSON mode and the preview show the change", async () => {
        await openChoice();
        fireEvent.change(field("spinbutton", "Alignment chance (%)"), { target: { value: "60" } });
        pick("Alignment 2", "Described in words");
        fireEvent.change(field("textbox", "Alignment 2 in words"), {
          target: { value: "neutral oozy" },
        });
        fireEvent.change(field("textbox", "Alignment prefix"), { target: { value: "usually" } });
        mode("JSON");

        expect(JSON.parse(jsonText("Monster JSON"))).toMatchObject({
          alignmentPrefix: "usually ",
          alignment: [
            { alignment: ["C", "G"], chance: 60, note: "when calm" },
            { special: "neutral oozy" },
          ],
        });
        mode("Preview");
        expect(
          within(editor()).getByText(
            "Medium humanoid (goblinoid), usually chaotic good (60%) when calm or neutral oozy",
          ),
        ).toBeInTheDocument();
      });

      it("holds a chance between 0 and 100", async () => {
        await openChoice();
        fireEvent.change(field("spinbutton", "Alignment chance (%)"), { target: { value: "500" } });
        fireEvent.change(field("spinbutton", "Alignment 2 chance (%)"), {
          target: { value: "-10" },
        });
        mode("JSON");

        expect(JSON.parse(jsonText("Monster JSON")).alignment).toMatchObject([
          { chance: 100 },
          { chance: 0 },
        ]);
      });

      it("picks a range, and shows one written in JSON", async () => {
        await openChoice();
        click("Remove alignment 2");
        pick("Alignment", "Any evil alignment");
        fireEvent.change(field("spinbutton", "Alignment chance (%)"), { target: { value: "" } });
        fireEvent.change(field("textbox", "Alignment note"), { target: { value: "" } });
        mode("JSON");

        expect(JSON.parse(jsonText("Monster JSON")).alignment).toEqual(["L", "NX", "C", "E"]);
        typeJson(
          "Monster JSON",
          JSON.stringify({ ...choice.json, alignment: ["C", "G", "NY", "E"] }),
        );
        mode("Step by step");
        expect(field("combobox", "Alignment")).toHaveTextContent("Any chaotic alignment");
      });
    });

    describe("prose armor classes", () => {
      const prose = {
        ...full,
        json: {
          ...full.json,
          ac: [
            { special: "13 + PB (natural armor)" },
            { ac: 17, from: ["mage armor"] },
            { special: "11 + the spell's level" },
            12,
          ],
        },
      };
      const openProse = async (writes: Parameters<typeof stubApi>[1] = []) => {
        const fetchMock = stubApi({ monsters: [prose] }, writes);
        renderPage("monsters");
        await editRow(monsters(), "Cinder Hound");
        await settled();
        return fetchMock;
      };

      it("shows them in the form with no note, and saves them untouched", async () => {
        const fetchMock = await openProse([{ status: 200, body: prose }]);

        expect(field("textbox", "Armor class in words")).toHaveValue("13 + PB (natural armor)");
        expect(screen.queryByRole("spinbutton", { name: "Armor class" })).not.toBeInTheDocument();
        expect(field("spinbutton", "Armor class 2")).toHaveValue(17);
        expect(field("textbox", "Armor class 3 in words")).toHaveValue("11 + the spell's level");
        expect(field("spinbutton", "Armor class 4")).toHaveValue(12);
        expect(within(editor()).queryByText(/cannot show/)).not.toBeInTheDocument();
        click("Save");

        await waitFor(() => expect(writesOf(fetchMock)).toHaveLength(1));
        const { source: _source, ...sent } = prose.json;
        expect(writesOf(fetchMock)[0]).toMatchObject({ body: { ...sent, edition: "one" } });
      });

      it("edits them in their places, and JSON mode and the preview show the change", async () => {
        await openProse();
        fireEvent.change(field("textbox", "Armor class in words"), {
          target: { value: "14 + PB (natural armor)" },
        });
        fireEvent.change(field("textbox", "Armor class 3 in words"), {
          target: { value: "10 + the spell's level" },
        });
        fireEvent.change(field("spinbutton", "Armor class 4"), { target: { value: "11" } });
        mode("JSON");

        expect(JSON.parse(jsonText("Monster JSON")).ac).toEqual([
          { special: "14 + PB (natural armor)" },
          { ac: 17, from: ["mage armor"] },
          { special: "10 + the spell's level" },
          11,
        ]);
        mode("Preview");
        expect(
          within(editor()).getByText(
            "14 + PB (natural armor), 17 (mage armor), 10 + the spell's level, 11",
          ),
        ).toBeInTheDocument();
      });

      it("shows a change made in JSON in the form", async () => {
        await openProse();
        mode("JSON");
        typeJson(
          "Monster JSON",
          JSON.stringify({
            ...prose.json,
            ac: [{ special: "equal to 10 + level" }, 15, { special: "15 with a shield" }],
          }),
        );
        mode("Step by step");

        expect(field("textbox", "Armor class in words")).toHaveValue("equal to 10 + level");
        expect(field("spinbutton", "Armor class 2")).toHaveValue(15);
        expect(field("textbox", "Armor class 3 in words")).toHaveValue("15 with a shield");
      });

      it("notes hit points written as prose", async () => {
        stubApi({
          monsters: [{ ...prose, json: { ...prose.json, hp: { special: "half its maximum" } } }],
        });
        renderPage("monsters");
        await editRow(monsters(), "Cinder Hound");
        await settled();

        expect(
          within(editor()).getByText(
            "The hit points are stated in a way the form cannot show. Edit them in JSON.",
          ),
        ).toBeInTheDocument();
      });
    });

    describe("traits, actions, reactions and legendary actions", () => {
      const list = { type: "list", style: "list-hang-notitle", items: ["a", "b"] };
      const section = { type: "entries", name: "Heartstone", entries: ["Turns ethereal."] };
      const table = {
        type: "table",
        caption: "Bag of Souls",
        colLabels: ["d6", "Soul"],
        rows: [
          ["1", "Bat"],
          ["2", "Owl"],
        ],
      };
      const withText = {
        ...full,
        json: {
          ...full.json,
          trait: [
            { name: "Nimble", entries: ["Moves well."] },
            { name: "Pack", entries: ["Intro.", list] },
            "stray",
            { name: "Keen", entries: ["Smells {@condition prone}."], hidden: true },
          ],
          action: [{ name: "Bite", entries: ["{@atk mw} {@hit 4} to hit.", section] }],
        },
      };
      const withTable = {
        ...withText,
        json: {
          ...withText.json,
          action: [...withText.json.action, { name: "Spit", entries: ["Spits.", table] }],
        },
      };
      const openText = async (
        writes: Parameters<typeof stubApi>[1] = [],
        monster: typeof withText | typeof withTable = withText,
      ) => {
        const fetchMock = stubApi({ monsters: [monster] }, writes);
        renderPage("monsters");
        await editRow(monsters(), "Cinder Hound");
        await settled();
        stepTo("Traits");
        return fetchMock;
      };

      it("saves a stored monster with them untouched", async () => {
        const fetchMock = await openText([{ status: 200, body: withText }]);
        click("Save");

        await waitFor(() => expect(writesOf(fetchMock)).toHaveLength(1));
        const { source: _source, ...sent } = withText.json;
        expect(writesOf(fetchMock)[0]).toMatchObject({ body: { ...sent, edition: "one" } });
      });

      it("edits, adds, moves and removes rows without moving the ones it cannot show", async () => {
        await openText();
        fireEvent.change(field("textbox", "Traits 1 name"), { target: { value: "Agile" } });
        fireEvent.change(field("textbox", "Traits 1 rules text"), {
          target: { value: "First.\n\nSecond {@dice 1d4}." },
        });
        click("Move trait 4 up");
        click("Add a trait");
        fireEvent.change(field("textbox", "Traits 5 name"), { target: { value: "New" } });
        click("Remove trait 2");
        mode("JSON");

        expect(JSON.parse(jsonText("Monster JSON")).trait).toEqual([
          { name: "Agile", entries: ["First.", "Second {@dice 1d4}."] },
          { name: "Keen", entries: ["Smells {@condition prone}."], hidden: true },
          "stray",
          { name: "New" },
        ]);
      });

      it("edits actions, reactions and legendary actions", async () => {
        await openText();
        fireEvent.change(field("textbox", "Actions 1 name"), { target: { value: "Maul" } });
        stepTo("Reactions");
        click("Add a reaction");
        fireEvent.change(field("textbox", "Reactions 1 name"), { target: { value: "Dodge" } });
        stepTo("Legendary actions");
        click("Add a legendary action");
        fireEvent.change(field("textbox", "Legendary actions 1 name"), {
          target: { value: "Lunge" },
        });
        mode("JSON");

        const json = JSON.parse(jsonText("Monster JSON"));
        expect(json.action[0].name).toBe("Maul");
        expect(json.reaction).toEqual([{ name: "Dodge" }]);
        expect(json.legendary).toEqual([{ name: "Lunge" }]);
      });

      it("drops a group when its last row is removed", async () => {
        await openText();
        stepTo("Traits");
        click("Remove action 1");
        mode("JSON");

        expect(JSON.parse(jsonText("Monster JSON"))).not.toHaveProperty("action");
      });

      it("shows a change made in JSON in the form", async () => {
        await openText();
        mode("JSON");
        typeJson(
          "Monster JSON",
          JSON.stringify({ ...withText.json, trait: [{ name: "Fresh", entries: ["Text."] }] }),
        );
        mode("Step by step");
        stepTo("Traits");

        expect(field("textbox", "Traits 1 name")).toHaveValue("Fresh");
        expect(field("textbox", "Traits 1 rules text")).toHaveValue("Text.");
      });

      it("leaves a group stored as text alone", async () => {
        const fetchMock = await openText([{ status: 200, body: withText }]);
        mode("JSON");
        typeJson("Monster JSON", JSON.stringify({ ...withText.json, trait: "text" }));
        mode("Step by step");
        stepTo("Traits");

        expect(within(editor()).getByText(/shape the form cannot show/)).toBeInTheDocument();
        click("Save");
        await waitFor(() => expect(writesOf(fetchMock)).toHaveLength(1));
        expect(writesOf(fetchMock)[0]).toMatchObject({ body: { trait: "text" } });
      });

      it("keeps a nameless row nameless when its rules text is edited", async () => {
        await openText();
        mode("JSON");
        typeJson(
          "Monster JSON",
          JSON.stringify({ ...withText.json, trait: [{ entries: ["Old."] }] }),
        );
        mode("Step by step");
        stepTo("Traits");
        fireEvent.change(field("textbox", "Traits 1 rules text"), { target: { value: "New." } });
        mode("JSON");

        expect(JSON.parse(jsonText("Monster JSON")).trait).toEqual([{ entries: ["New."] }]);
      });

      it("shows a row's paragraphs and each list item on its own line", async () => {
        await openText();

        expect(field("textbox", "Traits 2 rules text")).toHaveValue("Intro.");
        expect(field("textbox", "Traits 2 list 1 item 1")).toHaveValue("a");
        expect(field("textbox", "Traits 2 list 1 item 2")).toHaveValue("b");
        expect(field("textbox", "Traits 2 rules text after list 1")).toHaveValue("");
      });

      it("adds, edits and removes lists and their items", async () => {
        await openText();
        fireEvent.change(field("textbox", "Traits 2 list 1 item 1"), { target: { value: "A" } });
        click("Remove item 2 of list 1 of trait 2");
        click("Add an item to list 1 of trait 2");
        fireEvent.change(field("textbox", "Traits 2 list 1 item 2"), { target: { value: "C" } });
        fireEvent.change(field("textbox", "Traits 2 rules text after list 1"), {
          target: { value: "Outro." },
        });
        click("Add a list to trait 1");
        fireEvent.change(field("textbox", "Traits 1 list 1 item 1"), { target: { value: "x" } });
        mode("JSON");

        const [nimble, pack] = JSON.parse(jsonText("Monster JSON")).trait;
        expect(pack.entries).toEqual(["Intro.", { ...list, items: ["A", "C"] }, "Outro."]);
        expect(nimble.entries).toEqual(["Moves well.", { type: "list", items: ["x"] }]);

        mode("Step by step");
        stepTo("Traits");
        click("Remove list 1 of trait 2");
        mode("JSON");
        expect(JSON.parse(jsonText("Monster JSON")).trait[1].entries).toEqual(["Intro.", "Outro."]);
      });

      it("shows a list changed in JSON in the form and the preview", async () => {
        await openText();
        mode("JSON");
        typeJson(
          "Monster JSON",
          JSON.stringify({
            ...withText.json,
            trait: [{ name: "Fresh", entries: [{ type: "list", items: ["Claw.", "Bite."] }] }],
          }),
        );
        mode("Step by step");
        stepTo("Traits");

        expect(field("textbox", "Traits 1 rules text")).toHaveValue("");
        expect(field("textbox", "Traits 1 list 1 item 2")).toHaveValue("Bite.");
        fireEvent.change(field("textbox", "Traits 1 list 1 item 2"), {
          target: { value: "Gore." },
        });
        mode("Preview");
        expect(within(editor()).getByText("Gore.")).toBeInTheDocument();
      });

      it("adds, edits, moves and removes a nested section", async () => {
        await openText();
        expect(field("textbox", "Actions 1 section 1 name")).toHaveValue("Heartstone");
        expect(field("textbox", "Actions 1 section 1 rules text")).toHaveValue("Turns ethereal.");

        fireEvent.change(field("textbox", "Actions 1 section 1 name"), {
          target: { value: "Soul Bag" },
        });
        fireEvent.change(field("textbox", "Actions 1 section 1 rules text"), {
          target: { value: "Holds a soul.\n\nOne at a time." },
        });
        click("Add a list to action 1");
        fireEvent.change(field("textbox", "Actions 1 list 1 item 1"), { target: { value: "x" } });
        click("Add a section to action 1");
        fireEvent.change(field("textbox", "Actions 1 section 2 name"), {
          target: { value: "Heartstone" },
        });
        fireEvent.change(field("textbox", "Actions 1 rules text after section 2"), {
          target: { value: "Outro." },
        });
        click("Move section 2 of action 1 up");
        click("Move section 2 of action 1 up");
        expect(field("textbox", "Actions 1 section 1 name")).toHaveValue("Heartstone");
        mode("JSON");

        const soulBag = {
          type: "entries",
          name: "Soul Bag",
          entries: ["Holds a soul.", "One at a time."],
        };
        expect(JSON.parse(jsonText("Monster JSON")).action[0].entries).toEqual([
          "{@atk mw} {@hit 4} to hit.",
          { type: "entries", name: "Heartstone", entries: [] },
          soulBag,
          { type: "list", items: ["x"] },
          "Outro.",
        ]);

        mode("Step by step");
        stepTo("Traits");
        click("Remove section 1 of action 1");
        mode("JSON");
        expect(JSON.parse(jsonText("Monster JSON")).action[0].entries).toEqual([
          "{@atk mw} {@hit 4} to hit.",
          soulBag,
          { type: "list", items: ["x"] },
          "Outro.",
        ]);
      });

      it("adds, edits and removes a table with its rows and columns", async () => {
        await openText([], withTable);
        expect(field("textbox", "Actions 2 table 1 caption")).toHaveValue("Bag of Souls");
        expect(field("textbox", "Actions 2 table 1 column 2 label")).toHaveValue("Soul");
        expect(field("textbox", "Actions 2 table 1 row 2 column 2")).toHaveValue("Owl");

        fireEvent.change(field("textbox", "Actions 2 table 1 caption"), {
          target: { value: "Souls" },
        });
        fireEvent.change(field("textbox", "Actions 2 table 1 row 1 column 2"), {
          target: { value: "Rat" },
        });
        click("Add a column to table 1 of action 2");
        fireEvent.change(field("textbox", "Actions 2 table 1 column 3 label"), {
          target: { value: "Cost" },
        });
        click("Add a row to table 1 of action 2");
        fireEvent.change(field("textbox", "Actions 2 table 1 row 3 column 1"), {
          target: { value: "3" },
        });
        click("Remove row 2 of table 1 of action 2");
        click("Remove column 2 of table 1 of action 2");
        click("Add a table to action 2");
        fireEvent.change(field("textbox", "Actions 2 table 2 row 1 column 1"), {
          target: { value: "x" },
        });
        mode("JSON");

        expect(JSON.parse(jsonText("Monster JSON")).action[1].entries.slice(1)).toEqual([
          {
            type: "table",
            caption: "Souls",
            colLabels: ["d6", "Cost"],
            rows: [
              ["1", ""],
              ["3", ""],
            ],
          },
          { type: "table", rows: [["x", ""]] },
        ]);

        mode("Step by step");
        stepTo("Traits");
        click("Remove table 2 of action 2");
        click("Remove table 1 of action 2");
        mode("JSON");
        expect(JSON.parse(jsonText("Monster JSON")).action[1].entries).toEqual(["Spits."]);
      });

      it("shows a table changed in JSON in the form and the preview", async () => {
        await openText([], withTable);
        mode("JSON");
        typeJson(
          "Monster JSON",
          JSON.stringify({
            ...withText.json,
            trait: [{ name: "Items", entries: [{ ...table, caption: "Bag" }] }],
          }),
        );
        mode("Step by step");
        stepTo("Traits");

        expect(field("textbox", "Traits 1 table 1 caption")).toHaveValue("Bag");
        fireEvent.change(field("textbox", "Traits 1 table 1 row 1 column 2"), {
          target: { value: "Moth" },
        });
        mode("Preview");
        const preview = within(editor());
        expect(preview.getByText("Bag")).toBeInTheDocument();
        expect(preview.getByText("Moth")).toBeInTheDocument();
      });

      it("shows a nested section changed in JSON in the form and the preview", async () => {
        await openText();
        mode("JSON");
        typeJson(
          "Monster JSON",
          JSON.stringify({
            ...withText.json,
            trait: [{ name: "Items", entries: ["Carries two.", { ...section, name: "Soul Bag" }] }],
          }),
        );
        mode("Step by step");
        stepTo("Traits");

        expect(field("textbox", "Traits 1 section 1 name")).toHaveValue("Soul Bag");
        fireEvent.change(field("textbox", "Traits 1 section 1 rules text"), {
          target: { value: "Holds a soul." },
        });
        mode("Preview");
        const preview = within(editor());
        expect(preview.getByText(/Soul Bag/)).toBeInTheDocument();
        expect(preview.getByText("Holds a soul.")).toBeInTheDocument();
      });

      it("previews them", async () => {
        await openText();
        fireEvent.change(field("textbox", "Actions 1 rules text"), {
          target: { value: "Bites {@damage 1d6}." },
        });
        mode("Preview");

        const preview = within(editor());
        expect(preview.getByText("Nimble")).toBeInTheDocument();
        expect(preview.getByText("Bite")).toBeInTheDocument();
        expect(preview.getByText("1d6")).toBeInTheDocument();
      });
    });

    describe("bonus actions, mythic actions and their headers", () => {
      const withGroups = {
        ...full,
        json: {
          ...full.json,
          bonus: [
            { name: "Dash", entries: ["Moves."] },
            { name: "Hide", entries: ["Hides."] },
          ],
          reactionHeader: ["Reacts twice a round."],
          reaction: [{ name: "Parry", entries: ["Adds 2 to its AC."] }],
          legendary: [{ name: "Lunge", entries: ["Lunges."] }],
          legendaryActions: 2,
          mythicHeader: ["Once bloodied, it acts again."],
          mythic: [{ name: "Flare", entries: ["Burns."] }],
        },
      };
      const openGroups = async (writes: Parameters<typeof stubApi>[1] = []) => {
        const fetchMock = stubApi({ monsters: [withGroups] }, writes);
        renderPage("monsters");
        await editRow(monsters(), "Cinder Hound");
        await settled();
        return fetchMock;
      };

      it("saves a stored monster with them untouched", async () => {
        const fetchMock = await openGroups([{ status: 200, body: withGroups }]);
        stepTo("Mythic actions");
        click("Save");

        await waitFor(() => expect(writesOf(fetchMock)).toHaveLength(1));
        const { source: _source, ...sent } = withGroups.json;
        expect(writesOf(fetchMock)[0]).toMatchObject({ body: { ...sent, edition: "one" } });
      });

      it("adds, edits, moves and removes bonus actions", async () => {
        await openGroups();
        stepTo("Bonus actions");
        fireEvent.change(field("textbox", "Bonus actions 1 rules text"), {
          target: { value: "Moves {@dice 1d4} feet." },
        });
        click("Move bonus action 2 up");
        click("Add a bonus action");
        fireEvent.change(field("textbox", "Bonus actions 3 name"), { target: { value: "Leap" } });
        click("Remove bonus action 1");
        mode("JSON");

        expect(JSON.parse(jsonText("Monster JSON")).bonus).toEqual([
          { name: "Dash", entries: ["Moves {@dice 1d4} feet."] },
          { name: "Leap" },
        ]);
      });

      it("edits mythic actions, the headers and the legendary action uses", async () => {
        await openGroups();
        stepTo("Reactions");
        fireEvent.change(field("textbox", "Reactions introduction"), {
          target: { value: "Reacts thrice a round." },
        });
        stepTo("Legendary actions");
        fireEvent.change(field("spinbutton", "Legendary action uses"), { target: { value: "4" } });
        fireEvent.change(field("textbox", "Legendary actions introduction"), {
          target: { value: "Acts between turns.\n\nOne at a time." },
        });
        fireEvent.change(field("textbox", "Mythic actions introduction"), {
          target: { value: "" },
        });
        click("Add a mythic action");
        fireEvent.change(field("textbox", "Mythic actions 2 name"), { target: { value: "Nova" } });
        mode("JSON");

        const json = JSON.parse(jsonText("Monster JSON"));
        expect(json.reactionHeader).toEqual(["Reacts thrice a round."]);
        expect(json.legendaryActions).toBe(4);
        expect(json.legendaryHeader).toEqual(["Acts between turns.", "One at a time."]);
        expect(json).not.toHaveProperty("mythicHeader");
        expect(json.mythic).toEqual([{ name: "Flare", entries: ["Burns."] }, { name: "Nova" }]);
      });

      it("shows a change made in JSON in the form", async () => {
        await openGroups();
        mode("JSON");
        typeJson(
          "Monster JSON",
          JSON.stringify({
            ...withGroups.json,
            bonus: [{ name: "Skulk", entries: ["Sneaks."] }],
            legendaryActions: 1,
            mythicHeader: ["Fresh."],
          }),
        );
        mode("Step by step");
        stepTo("Bonus actions");
        expect(field("textbox", "Bonus actions 1 name")).toHaveValue("Skulk");
        expect(field("textbox", "Reactions introduction")).toHaveValue("Reacts twice a round.");
        stepTo("Mythic actions");

        expect(field("spinbutton", "Legendary action uses")).toHaveValue(1);
        expect(field("textbox", "Mythic actions introduction")).toHaveValue("Fresh.");
      });

      it("previews them", async () => {
        await openGroups();
        stepTo("Legendary actions");
        fireEvent.change(field("spinbutton", "Legendary action uses"), { target: { value: "5" } });
        mode("Preview");

        const preview = within(editor());
        expect(preview.getByText("Bonus Actions")).toBeInTheDocument();
        expect(preview.getByText("Hide")).toBeInTheDocument();
        expect(preview.getByText("Reacts twice a round.")).toBeInTheDocument();
        expect(preview.getByText("Legendary action uses: 5.")).toBeInTheDocument();
        expect(preview.getByText("Once bloodied, it acts again.")).toBeInTheDocument();
        expect(preview.getByText("Flare")).toBeInTheDocument();
      });
    });

    describe("spellcasting", () => {
      const withSpells = {
        ...full,
        json: {
          ...full.json,
          spellcasting: [
            {
              name: "Innate Spellcasting",
              type: "spellcasting",
              ability: "cha",
              headerEntries: ["The hound casts these spells."],
              will: ["{@spell light}", { entry: "{@spell shield}", hidden: true }],
              daily: { "1e": ["{@spell fly}"] },
              spells: { "3": { lower: 1, slots: 2, spells: ["{@spell fireball}"] } },
              weekly: { "1": ["{@spell scrying}"] },
              hidden: ["weekly"],
            },
          ],
        },
      };
      const openSpells = async (writes: Parameters<typeof stubApi>[1] = []) => {
        const fetchMock = stubApi({ monsters: [withSpells] }, writes);
        vi.stubGlobal(
          "fetch",
          vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
            if (!String(input).startsWith("/api/search?")) return fetchMock(input, init);
            const hit = { type: "spell", name: "Misty Step", source: "XPHB", edition: "one" };
            return json(200, { items: [hit], total: 1, limit: 20, offset: 0 });
          }),
        );
        renderPage("monsters");
        await editRow(monsters(), "Cinder Hound");
        await settled();
        stepTo("Spellcasting");
        return fetchMock;
      };
      const pickSpell = async (list: string) => {
        fireEvent.change(field("combobox", `Add a spell to ${list}`), {
          target: { value: "misty" },
        });
        fireEvent.click(await screen.findByRole("option", { name: /^Misty Step/ }));
      };
      const spellcasting = () => {
        mode("JSON");
        const text = jsonText("Monster JSON");
        mode("Step by step");
        return JSON.parse(text).spellcasting;
      };

      it("saves a stored monster with them untouched", async () => {
        const fetchMock = await openSpells([{ status: 200, body: withSpells }]);
        click("Save");

        await waitFor(() => expect(writesOf(fetchMock)).toHaveLength(1));
        const { source: _source, ...sent } = withSpells.json;
        expect(writesOf(fetchMock)[0]).toMatchObject({ body: { ...sent, edition: "one" } });
      });

      it("adds, edits and removes a block", async () => {
        await openSpells();
        click("Add a spellcasting block");
        fireEvent.change(field("textbox", "Spellcasting 2 name"), {
          target: { value: "Spellcasting" },
        });
        pick("Spellcasting 2 ability", "Wisdom");
        pick("Spellcasting 2 shows as", "Action");
        fireEvent.change(field("textbox", "Spellcasting 2 header"), {
          target: { value: "The hound casts {@spell sleep}." },
        });
        fireEvent.change(field("textbox", "Spellcasting 2 footer"), {
          target: { value: "It needs no components." },
        });
        click("Remove spellcasting block 1");

        expect(spellcasting()).toEqual([
          {
            name: "Spellcasting",
            type: "spellcasting",
            ability: "wis",
            displayAs: "action",
            headerEntries: ["The hound casts {@spell sleep}."],
            footerEntries: ["It needs no components."],
          },
        ]);
      });

      it("edits spells at will, by frequency and by level, picked from the catalog", async () => {
        await openSpells();
        expect(field("textbox", "Spellcasting 1 header")).toHaveValue(
          "The hound casts these spells.",
        );
        await pickSpell("Spellcasting 1 rituals");
        click("Remove light from Spellcasting 1 at will");
        fireEvent.change(field("spinbutton", "Spellcasting 1 frequency 1 uses"), {
          target: { value: "3" },
        });
        fireEvent.click(field("checkbox", "Spellcasting 1 frequency 1 each"));
        pick("Spellcasting 1 frequency 1 kind", "Per long rest");
        click("Add a frequency to Spellcasting 1");
        await pickSpell("Spellcasting 1 frequency 2");
        fireEvent.change(field("spinbutton", "Spellcasting 1 spell level 1 slots"), {
          target: { value: "4" },
        });
        click("Add a spell level to Spellcasting 1");
        pick("Spellcasting 1 spell level 2 level", "Cantrips");
        await pickSpell("Spellcasting 1 spell level 2");

        expect(spellcasting()).toEqual([
          {
            name: "Innate Spellcasting",
            type: "spellcasting",
            ability: "cha",
            headerEntries: ["The hound casts these spells."],
            will: [{ entry: "{@spell shield}", hidden: true }],
            daily: { "1e": ["{@spell misty step|XPHB}"] },
            spells: {
              "0": { spells: ["{@spell misty step|XPHB}"] },
              "3": { lower: 1, slots: 4, spells: ["{@spell fireball}"] },
            },
            weekly: { "1": ["{@spell scrying}"] },
            hidden: ["weekly"],
            ritual: ["{@spell misty step|XPHB}"],
            restLong: { "3": ["{@spell fly}"] },
          },
        ]);
      });

      it("refuses a frequency with no uses, naming the reason", async () => {
        const fetchMock = await openSpells();
        fireEvent.change(field("spinbutton", "Spellcasting 1 frequency 1 uses"), {
          target: { value: "" },
        });
        click("Save");

        expect(within(editor()).getByText(/Uses of 1 or more/)).toBeInTheDocument();
        expect(field("spinbutton", "Spellcasting 1 frequency 1 uses")).toHaveValue(null);
        expect(writesOf(fetchMock)).toEqual([]);
      });

      it("hides a control whose stored value the form cannot read", async () => {
        await openSpells();
        mode("JSON");
        const [block] = withSpells.json.spellcasting;
        typeJson(
          "Monster JSON",
          JSON.stringify({ ...withSpells.json, spellcasting: [{ ...block, name: 3, will: "x" }] }),
        );
        mode("Step by step");

        expect(screen.queryByRole("textbox", { name: "Spellcasting 1 name" })).toBeNull();
        expect(
          screen.queryByRole("combobox", { name: "Add a spell to Spellcasting 1 at will" }),
        ).toBeNull();
        expect(field("combobox", "Spellcasting 1 ability")).toBeInTheDocument();
        expect(
          within(editor()).getByText(/also holds what the form cannot show/),
        ).toBeInTheDocument();
      });

      it("shows a change made in JSON in the form and the preview", async () => {
        await openSpells();
        mode("JSON");
        const [block] = withSpells.json.spellcasting;
        typeJson(
          "Monster JSON",
          JSON.stringify({
            ...withSpells.json,
            spellcasting: [{ ...block, name: "Psionics", displayAs: "action" }],
          }),
        );
        mode("Step by step");
        expect(field("textbox", "Spellcasting 1 name")).toHaveValue("Psionics");
        expect(field("combobox", "Spellcasting 1 shows as")).toHaveTextContent("Action");
        mode("Preview");

        const preview = within(editor());
        expect(preview.getByText("Psionics")).toBeInTheDocument();
        expect(preview.getByText("The hound casts these spells.")).toBeInTheDocument();
        expect(preview.getByText("1st-3rd level (2 3rd-level slots):")).toBeInTheDocument();
      });
    });

    it("previews them", async () => {
      await openFull();
      mode("Preview");

      const preview = within(editor());
      expect(preview.getByText("Medium humanoid (goblinoid), neutral evil")).toBeInTheDocument();
      expect(preview.getByText(/13 \(natural armor\), 17 \(mage armor\)/)).toBeInTheDocument();
      expect(preview.getByText(/darkvision 60 ft\./)).toBeInTheDocument();
      expect(preview.getByText(/Common, Goblin/)).toBeInTheDocument();
    });
  });

  it("previews the stat block as the catalog renders it", async () => {
    stubApi(lists);
    renderPage("monsters");

    await editRow(monsters(), "Cinder Hound");
    await settled();
    mode("Preview");

    const preview = within(editor());
    expect(preview.getByText("Medium monstrosity")).toBeInTheDocument();
    expect(preview.getByText("Armor Class")).toBeInTheDocument();
    expect(preview.getByText(/22 \(4d8 \+ 4\)/)).toBeInTheDocument();
  });

  it("refuses a score above 30, naming the reason", async () => {
    const fetchMock = stubApi(lists);
    renderPage("monsters");

    await editRow(monsters(), "Cinder Hound");
    await settled();
    stepTo("Ability scores");
    fireEvent.change(field("spinbutton", "Strength"), { target: { value: "31" } });
    click("Save");

    expect(field("spinbutton", "Strength")).toHaveAttribute("aria-invalid", "true");
    expect(within(editor()).getByText("Too big: expected number to be <=30")).toBeInTheDocument();
    expect(writesOf(fetchMock)).toEqual([]);
  });

  it("refuses an empty speed with its reason", async () => {
    stubApi(lists);
    renderPage("monsters");

    await editRow(monsters(), "Cinder Hound");
    await settled();
    fireEvent.change(field("spinbutton", "Walking (ft.)"), { target: { value: "" } });
    click("Save");

    expect(await within(editor()).findByText("A speed")).toBeInTheDocument();
  });

  it("says why a save failed when the name is used in the edition", async () => {
    stubApi(lists, [
      {
        status: 409,
        body: { error: "The homebrew monster m2 is already named Cinder Hound in the one edition" },
      },
    ]);
    renderPage("monsters");

    fireEvent.click(within(monsters()).getByRole("button", { name: "Add monster" }));
    await settled();
    click("Save");

    expect(
      await within(editor()).findByText(
        /^Save failed: .*is already named Cinder Hound in the one edition/,
      ),
    ).toBeInTheDocument();
  });

  it("deletes a monster", async () => {
    const fetchMock = stubApi(lists, [{ status: 204 }]);
    renderPage("monsters");

    fireEvent.click(await within(monsters()).findByRole("button", { name: "Delete Cinder Hound" }));
    const dialog = screen.getByRole("dialog", { name: "Delete Cinder Hound?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(writesOf(fetchMock)).toEqual([
      { url: "/api/homebrew/monsters/m1", method: "DELETE", body: undefined },
    ]);
  });

  it("lists a deleted monster and restores it", async () => {
    const fetchMock = stubApi(
      {
        history: {
          reversible: [],
          deleted: [
            {
              collection: "monsters",
              id: "m9",
              name: "Cinder Hound",
              edition: "one",
              deletedAt: CREATED_AT,
            },
          ],
        },
      },
      [{ status: 204 }],
    );
    renderPage("deleted");

    const section = screen.getByRole("region", { name: "Recently deleted" });
    expect(await within(section).findByText("Cinder Hound")).toBeVisible();
    fireEvent.click(within(section).getByRole("button", { name: "Restore Cinder Hound" }));

    await waitFor(() =>
      expect(writesOf(fetchMock)).toEqual([
        { url: "/api/homebrew/monsters/m9/restore", method: "POST", body: undefined },
      ]),
    );
  });
});

describe("a held row's feature a spell was picked for", () => {
  const trait = (name: string) => ({ type: "entries", name, entries: ["Magic."] });
  const stored = (id: string, json: Record<string, unknown>, extra = {}) => ({
    id,
    name: json.name,
    edition: "one",
    json: { ...json, source: "HB" },
    createdAt: CREATED_AT,
    ...extra,
  });
  const owned = { kind: "classFeature" as const, level: 1 };
  type Draft = {
    name: string;
    entries: unknown[];
    features: [{ name: string; entries: string[] }];
  };
  const cases = [
    {
      kind: "classes",
      region: "Classes",
      name: "Warden",
      label: "Class JSON",
      lists: {
        classes: [stored("c1", CLASS_STARTERS[0].entry, { hitDie: 10 })],
        "/api/homebrew/classes/c1/features": [
          { name: "Second Wind", level: 1, entries: ["Rally."] },
        ],
      },
      holds: { levels: [{ class: { homebrewId: "c1" } }] },
      pickedFor: {
        ...owned,
        ref: { name: "Second Wind", source: "HB" },
        class: { name: "Warden", source: "HB" },
      },
      orphan: (draft: Draft) => {
        draft.features[0].name = "Third Wind";
      },
      keep: (draft: Draft) => {
        draft.features[0].entries = ["Changed."];
      },
      consequence:
        "who picked spells for its features, so it keeps its name and each of those features its name and level. Keep them, or add new features beside them.",
    },
    {
      kind: "subclasses",
      region: "Subclasses",
      name: "Hearthkeeper",
      label: "Subclass JSON",
      lists: {
        "catalog one": [
          {
            name: "Fighter",
            source: "XPHB",
            edition: "one",
            hitDie: 10,
            json: { name: "Fighter" },
          },
        ],
        subclasses: [
          stored(
            "s1",
            { name: "Hearthkeeper", shortName: "Hearthkeeper", entries: ["Guards the fire."] },
            { className: "Fighter", classSource: "XPHB" },
          ),
        ],
        "/api/homebrew/subclasses/s1/features": [
          { name: "Hearth Ward", level: 3, entries: ["Ward."] },
        ],
      },
      holds: {
        levels: [{ class: { name: "Fighter", source: "XPHB" }, subclass: { homebrewId: "s1" } }],
      },
      pickedFor: {
        ...owned,
        ref: { name: "Hearth Ward", source: "HB" },
        class: { name: "Fighter", source: "XPHB" },
        level: 3,
        subclass: { shortName: "Hearthkeeper", source: "HB" },
      },
      orphan: (draft: Draft) => {
        draft.features[0].name = "Hearth Guard";
      },
      keep: (draft: Draft) => {
        draft.features[0].entries = ["Changed."];
      },
      consequence:
        "who picked spells for its features, so it keeps its name and each of those features its name and level. Keep them, or add new features beside them.",
    },
    {
      kind: "races",
      region: "Races",
      name: "Duskling",
      label: "Race JSON",
      lists: {
        races: [stored("r1", { ...RACE_STARTERS[0].entry, entries: [trait("Fey Gift")] })],
      },
      holds: { race: { homebrewId: "r1" } },
      pickedFor: { kind: "race", ref: { name: "Fey Gift", source: "HB" } },
      orphan: (draft: Draft) => {
        draft.entries = [trait("Fae Gift")];
      },
      keep: (draft: Draft) => {
        draft.entries = [{ ...trait("Fey Gift"), entries: ["Changed."] }];
      },
      consequence:
        "who picked spells for its traits, so each of those traits keeps its name. Keep them, or add a new trait beside them.",
    },
    {
      kind: "subraces",
      region: "Subraces",
      name: "Moonlit",
      label: "Subrace JSON",
      lists: {
        "races one": [{ name: "Elf", source: "XPHB", edition: "one", json: { name: "Elf" } }],
        subraces: [
          stored(
            "u1",
            { name: "Moonlit", entries: [trait("Moon Gift")] },
            { raceName: "Elf", raceSource: "XPHB" },
          ),
        ],
      },
      holds: { race: { name: "Elf", source: "XPHB" }, subrace: { homebrewId: "u1" } },
      pickedFor: { kind: "race", ref: { name: "Moon Gift", source: "HB" } },
      orphan: (draft: Draft) => {
        draft.entries = [];
      },
      keep: (draft: Draft) => {
        draft.entries = [{ ...trait("Moon Gift"), entries: ["Changed."] }];
      },
      consequence:
        "who picked spells for its traits, so each of those traits keeps its name. Keep them, or add a new trait beside them.",
    },
    {
      kind: "optional-features",
      region: "Optional features",
      name: "Ember Sight",
      label: "Optional feature JSON",
      lists: {
        "optional-features": [
          stored("o1", { name: "Ember Sight", featureType: ["EI"], entries: ["Smoke."] }),
        ],
      },
      holds: {
        optionalFeatures: [
          {
            ref: { homebrewId: "o1" },
            featureType: "EI",
            grantedBy: { kind: "class", ref: { name: "Warlock", source: "XPHB" } },
          },
        ],
      },
      pickedFor: { kind: "optionalFeature", ref: { name: "Ember Sight", source: "HB" } },
      orphan: (draft: Draft) => {
        draft.name = "Ember Gaze";
      },
      keep: (draft: Draft) => {
        draft.entries = ["Changed."];
      },
      consequence:
        "who picked spells for it, so it keeps its name. Keep Ember Sight, or add an optional feature with the new name.",
    },
  ];
  const save = () => within(editor()).getByRole("button", { name: "Save" });

  describe.each(cases)("$kind", (each) => {
    const holder = () => {
      const record = characterRecord("x1", "Vex");
      return {
        ...record,
        definition: {
          ...record.definition,
          ...each.holds,
          spells: [
            {
              ref: { name: "Druidcraft", source: "XPHB" },
              prepared: false,
              pickedFor: each.pickedFor,
            },
          ],
        },
      };
    };
    const edit = async (change: (draft: Draft) => void) => {
      stubApi({ ...each.lists, characters: [holder()] });
      const client = renderPage(each.kind);
      await editRow(screen.getByRole("region", { name: each.region }), each.name);
      await settled();
      mode("JSON");
      const draft = JSON.parse(jsonText(each.label));
      change(draft);
      typeJson(each.label, JSON.stringify(draft));
      await waitFor(() => expect(client.getQueryState(charactersKey)?.status).toBe("success"));
    };

    it("holds Save on a change that orphans the pick", async () => {
      await edit(each.orphan);
      await waitFor(() => expect(save()).toHaveAttribute("aria-disabled", "true"));
      fireEvent.click(within(editor()).getByRole("button", { name: "Why Save is unavailable" }));

      expect(
        within(editor()).getByText(`${each.name} is held by this character, ${each.consequence}`),
      ).toBeVisible();
    });

    it("leaves Save to a change that keeps the pick's feature", async () => {
      await edit(each.keep);
      await settled();
      expect(save()).not.toHaveAttribute("aria-disabled", "true");
    });
  });
});
