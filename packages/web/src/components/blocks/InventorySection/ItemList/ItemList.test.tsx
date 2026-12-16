import type { CharacterInventory, SheetItem } from "@dnd/catalog";
import {
  type CharacterDerived,
  characterDefinitionSchema,
  defaultCharacterState,
} from "@dnd/character";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { characterKey } from "../../../../hooks/characterKeys.ts";
import { useCharacter } from "../../../../hooks/useCharacter.ts";
import { setRolling } from "../../../../lib/rolling.ts";
import { characterRecord, derivedRecord } from "../../../../test/records.ts";
import { saveToasts } from "../../../../test/saveToasts.ts";
import { SaveToasts } from "../../../SaveToasts.tsx";
import { ItemList } from "./ItemList.tsx";

type ResolvedItem = Extract<SheetItem, { resolved: true }>;
const flags = { quantity: 1, carried: true, equipped: false, attuned: false };
const plain = {
  type: null,
  rarity: null,
  value: null,
  estimate: null,
  weapon: null,
  armor: null,
  offers: { abilities: null, proficiency: false, language: false },
  grants: {
    bonuses: [],
    abilities: { static: {}, bonus: {} },
    critThreshold: null,
    resource: null,
    speed: false,
  },
  charges: null,
  entries: [],
};

const ITEMS: SheetItem[] = [
  {
    resolved: true,
    name: "Longsword",
    source: "PHB",
    ...flags,
    ...plain,
    type: { abbreviation: "M", name: "Melee Weapon" },
    requiresAttunement: false,
    weight: 3,
    weapon: {
      category: "martial",
      damage: { dice: "1d8", type: "slashing" },
      bonus: { attack: 0, damage: 0 },
    },
  },
  {
    resolved: true,
    name: "Cloak of Protection",
    source: "DMG",
    ...flags,
    ...plain,
    attuned: true,
    requiresAttunement: true,
    weight: 1,
  },
  {
    resolved: true,
    name: "Ring of Warmth",
    source: "DMG",
    ...flags,
    ...plain,
    carried: false,
    requiresAttunement: true,
    weight: null,
  },
];

function vex(
  houseRules: Record<string, boolean> = {},
  firstEntry: object = {},
  edition: "classic" | "one" = "one",
) {
  const record = characterRecord("1", "Vex");
  const definition = characterDefinitionSchema.parse({
    ...record.definition,
    edition,
    houseRules,
    inventory: [
      { ref: { name: "Longsword", source: "PHB" }, ...firstEntry },
      { ref: { name: "Cloak of Protection", source: "DMG" }, attuned: true },
      { ref: { name: "Ring of Warmth", source: "DMG" }, carried: false },
    ],
  });
  return { ...record, definition };
}

const hit = (name: string, source: string, item: object = {}) => ({
  type: "item",
  name,
  source,
  edition: "one",
  item: { kinds: ["melee"], rarity: null, category: null, ...item },
});

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

const homebrew = {
  type: "item",
  id: "hb-1",
  name: "Lucky Coin",
  edition: "one",
  item: { kinds: ["other"], rarity: null, category: null },
};

function searchPage(url: string) {
  const params = new URL(url, "http://local").searchParams;
  if (params.get("type") === "language") {
    const items = [{ type: "language", name: "Elvish", source: "XPHB", edition: "one" }];
    return json({ items, total: 1, limit: 20, offset: 0 });
  }
  const kind = params.get("kind");
  const items =
    kind === "melee,ranged,ammunition"
      ? [hit("Dagger", "XPHB"), hit("+1 Armor", "XDMG", { variant: true })]
      : [
          hit("Rope", "XPHB", { kinds: ["gear"] }),
          hit("+1 Weapon", "XDMG", { variant: true }),
          homebrew,
        ];
  return json({ items, total: items.length, limit: 20, offset: 0 });
}

/** Answers the character's play state, with the effects `running`, and takes a write to it. */
function stateStub(running: string[]) {
  let state = { ...defaultCharacterState(), activeEffects: running.map((name) => ({ name })) };
  return (url: string, init?: RequestInit) => {
    if (url !== "/api/characters/1/state") return undefined;
    if (init?.method === "PUT") state = JSON.parse(String(init.body));
    return json({ characterId: "1", state, updatedAt: "2026-01-01T00:00:00.000Z" });
  };
}

/** `+1 Weapon` expanded over a Dagger, or the error a `status` other than 200 answers. */
function expansion(status: number, refusal: string) {
  if (status !== 200) return json({ error: refusal }, status);
  return json({
    name: "+1 Dagger",
    source: "XDMG",
    edition: "one",
    kind: "baseitem",
    type: "M|XPHB",
    rarity: "uncommon",
    requiresAttunement: false,
    json: { name: "+1 Dagger", source: "XDMG" },
  });
}

function variantReply(url: string, variantStatus: number, overrideStatus: number, refusal: string) {
  const [path, query] = url.split("?");
  if (path !== "/api/items/Dagger/XPHB/variants/%2B1%20Weapon/XDMG") {
    return json({ error: `nothing at ${url}` }, 404);
  }
  return expansion(query === "override=true" ? overrideStatus : variantStatus, refusal);
}

/**
 * Answers the character, its inventory, a search for "+1" or a base item, and a variant's
 * expansion. `refetch: false` holds every inventory read after the first, as a slow
 * refetch would, and `holdFirstPut` the first write until `releasePut` runs.
 */
let releasePut = () => {};

function stubApi({
  inventory = ITEMS,
  variantStatus = 200,
  overrideStatus = 200,
  refusal = "This base item does not meet the variant's requirements",
  refetch = true,
  holdFirstPut = false,
  houseRules,
  firstEntry,
  edition,
  homebrewItem,
  running = [],
}: {
  inventory?: SheetItem[];
  variantStatus?: number;
  overrideStatus?: number;
  refusal?: string;
  refetch?: boolean;
  holdFirstPut?: boolean;
  houseRules?: Record<string, boolean>;
  firstEntry?: object;
  edition?: "classic" | "one";
  /** The homebrew record `/api/homebrew/items/{id}` reads, which a `PUT` there renames. */
  homebrewItem?: { id: string; name: string };
  /** The names of the effects the state holds running. */
  running?: string[];
} = {}) {
  let reads = 0;
  let homebrewRow = homebrewItem;
  const homebrewReply = (url: string, init?: RequestInit) => {
    if (!homebrewRow || url !== `/api/homebrew/items/${homebrewRow.id}`) return undefined;
    if (init?.method === "PUT") {
      homebrewRow = { ...homebrewRow, name: JSON.parse(String(init.body)).name };
    }
    return json(homebrewRow);
  };
  const renamed = (items: SheetItem[]) =>
    items.map((item) =>
      homebrewRow && item.homebrewId === homebrewRow.id
        ? { ...item, name: homebrewRow.name }
        : item,
    );
  let record = vex(houseRules, firstEntry, edition);
  let held = holdFirstPut
    ? new Promise<void>((resolve) => {
        releasePut = resolve;
      })
    : undefined;
  const stateReply = stateStub(running);
  const bothReply = (url: string, init?: RequestInit) => {
    if (init?.method !== "PUT" || url !== "/api/characters/1/definition-and-state")
      return undefined;
    const body = JSON.parse(String(init.body));
    record = { ...record, definition: body.definition };
    return json({
      character: record,
      state: { characterId: "1", state: body.state, updatedAt: "2026-01-01T00:00:00.000Z" },
    });
  };
  const answer = async (url: string, init?: RequestInit) => {
    if (init?.method === "PUT") {
      const wait = held;
      held = undefined;
      await wait;
      record = { ...record, definition: JSON.parse(String(init.body)) };
      return json(record);
    }
    if (url === "/api/characters/1") return json(record);
    if (url === "/api/characters/1/inventory") {
      reads += 1;
      return reads > 1 && !refetch
        ? new Promise<Response>(() => {})
        : json({ items: renamed(inventory) });
    }
    if (url.startsWith("/api/search?")) return searchPage(url);
    if (url.startsWith("/api/items/"))
      return variantReply(url, variantStatus, overrideStatus, refusal);
    return json({ error: `nothing at ${url}` }, 404);
  };
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    return (
      homebrewReply(url, init) ?? stateReply(url, init) ?? bothReply(url, init) ?? answer(url, init)
    );
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function renderList(
  derived: CharacterDerived | null = derivedRecord(),
  inventory?: CharacterInventory["items"],
  stub: Parameters<typeof stubApi>[0] = {},
) {
  const fetchMock = stubApi({ inventory, ...stub });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const character = vex(stub.houseRules, stub.firstEntry, stub.edition);
  client.setQueryData(characterKey(character.id), character);
  render(
    <QueryClientProvider client={client}>
      <ItemList character={character} derived={derived ?? undefined} />
      <SaveToasts />
    </QueryClientProvider>,
  );
  return fetchMock;
}

/** The definition the last `PUT` wrote, once one has. */
async function written(fetchMock: ReturnType<typeof stubApi>) {
  await waitFor(() =>
    expect(fetchMock).toHaveBeenCalledWith("/api/characters/1", expect.anything()),
  );
  const puts = fetchMock.mock.calls.filter(([, init]) => init?.method === "PUT");
  return JSON.parse(String(puts.at(-1)?.[1]?.body));
}

const row = (name: string) => screen.getAllByText(name)[0]?.closest("li") as HTMLElement;

async function pick(label: string, query: string, option: RegExp) {
  fireEvent.change(screen.getByRole("combobox", { name: label }), { target: { value: query } });
  fireEvent.click(await screen.findByRole("option", { name: option }));
}

/** Opens `group`'s Add item modal and picks from its search. */
async function addFrom(group: string, query: string, option: RegExp) {
  fireEvent.click(await screen.findByLabelText(`Add item to ${group}`));
  await pick("Search items", query, option);
}

const searchedKinds = (fetchMock: ReturnType<typeof stubApi>) =>
  fetchMock.mock.calls
    .map(([url]) => String(url))
    .filter((url) => url.startsWith("/api/search?"))
    .map((url) => new URL(url, "http://local").searchParams.get("kind") ?? undefined);

// Edit loads the editor as its own chunk; loaded here, no test's wait has to cover the import.
beforeAll(async () => {
  await import("../../../HomebrewEditor/HomebrewEditor.tsx");
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("ItemList", () => {
  it("adds a picked item to the end of the inventory", async () => {
    const fetchMock = renderList();

    await screen.findByText("Longsword");
    await addFrom("Gear", "rope", /^Rope/);

    const definition = await written(fetchMock);
    expect(definition.inventory).toHaveLength(4);
    expect(definition.inventory[3]).toEqual({
      ref: { name: "Rope", source: "XPHB" },
      id: expect.any(String),
      ...flags,
    });
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "PUT")).toHaveLength(1);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByLabelText("Add item to Gear")).toHaveFocus();
  });

  it("searches a column's own items first, and every item once the filter is cleared", async () => {
    const fetchMock = renderList();

    await screen.findByText("Longsword");
    fireEvent.click(screen.getByLabelText("Add item to Armor"));
    fireEvent.change(screen.getByRole("combobox", { name: "Search items" }), {
      target: { value: "pl" },
    });
    await waitFor(() => expect(searchedKinds(fetchMock)).toContain("light,medium,heavy,shield"));
    const show = screen.getByRole("combobox", { name: "Show" });
    expect(show).toHaveTextContent("Armor");

    fireEvent.click(show);
    fireEvent.click(screen.getByRole("option", { name: "All items" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Search items" }), {
      target: { value: "rope" },
    });
    fireEvent.click(await screen.findByRole("option", { name: /^Rope/ }));

    expect((await written(fetchMock)).inventory[3]).toMatchObject({
      ref: { name: "Rope", source: "XPHB" },
    });
    expect(searchedKinds(fetchMock).at(-1)).toBeUndefined();
  });

  it("starts the Gear search on every kind but the weapons and armor", async () => {
    const fetchMock = renderList();

    await screen.findByText("Longsword");
    fireEvent.click(screen.getByLabelText("Add item to Gear"));
    fireEvent.change(screen.getByRole("combobox", { name: "Search items" }), {
      target: { value: "r" },
    });

    await waitFor(() =>
      expect(searchedKinds(fetchMock)).toContain(
        "ammunition,potion,scroll,ring,wand,rod,staff,wondrous,focus,gear,tool,treasure,other",
      ),
    );
  });

  it("adds a homebrew item by its id, the same way", async () => {
    const fetchMock = renderList();

    await screen.findByText("Longsword");
    await addFrom("Gear", "coin", /^Lucky Coin/);

    expect((await written(fetchMock)).inventory[3]).toEqual({
      ref: { homebrewId: "hb-1" },
      id: expect.any(String),
      ...flags,
    });
  });

  describe("a homebrew item's detail", () => {
    const record = {
      id: "hb-1",
      name: "Lucky Lantern",
      edition: "one",
      type: null,
      rarity: null,
      requiresAttunement: false,
      json: { name: "Lucky Lantern", source: "HB", entries: ["It glows."] },
      createdAt: "2026-01-01T00:00:00.000Z",
    };
    const inventory: SheetItem[] = [
      ITEMS[0] as SheetItem,
      {
        resolved: true,
        name: "Lucky Lantern",
        homebrewId: "hb-1",
        ...flags,
        ...plain,
        requiresAttunement: false,
        weight: null,
      },
      { resolved: false, name: "Homebrew", homebrewId: "gone", ...flags },
    ];
    const openDetail = (name: string) =>
      fireEvent.click(within(row(name)).getByRole("button", { name }));
    const detail = () => document.querySelector("dialog[open]") as HTMLElement;

    it("offers Edit, reading the row alone, and none on a catalog item or a missing one", async () => {
      const fetchMock = renderList(derivedRecord(), inventory, { homebrewItem: record });

      await screen.findByText("Lucky Lantern");
      openDetail("Lucky Lantern");
      expect(await within(detail()).findByRole("button", { name: "Edit" })).toBeInTheDocument();
      const urls = fetchMock.mock.calls.map(([url]) => String(url));
      expect(urls).toContain("/api/homebrew/items/hb-1");
      expect(urls).not.toContain("/api/homebrew/items");
      fireEvent(detail(), new Event("cancel", { cancelable: true }));

      openDetail("Longsword");
      expect(within(detail()).queryByRole("button", { name: "Edit" })).toBeNull();
      fireEvent(detail(), new Event("cancel", { cancelable: true }));

      expect(within(row("Homebrew")).queryByRole("button", { name: "Homebrew" })).toBeNull();
    });

    it("renames the inventory row once a rename from the sheet saves", async () => {
      renderList(derivedRecord(), inventory, { homebrewItem: record });

      await screen.findByText("Lucky Lantern");
      openDetail("Lucky Lantern");
      fireEvent.click(await within(detail()).findByRole("button", { name: "Edit" }));
      const editor = await waitFor(() => {
        const open = document.querySelectorAll<HTMLElement>("dialog[open]");
        expect(open).toHaveLength(2);
        return open[1] as HTMLElement;
      });
      fireEvent.change(within(editor).getByLabelText("Name", { selector: "input" }), {
        target: { value: "Cursed Lantern" },
      });
      fireEvent.click(within(editor).getByRole("button", { name: "Save" }));

      expect(await screen.findByRole("button", { name: "Cursed Lantern" })).toBeInTheDocument();
    });
  });

  it("offers each column's Add item button while the inventory is empty", async () => {
    renderList(derivedRecord(), []);

    expect(await screen.findByText("No weapons.")).toBeInTheDocument();
    for (const group of ["Weapons", "Armor", "Gear"]) {
      expect(screen.getByLabelText(`Add item to ${group}`)).toBeInTheDocument();
    }
  });

  it("notes an empty group in its card", async () => {
    renderList();

    await screen.findByText("Longsword");
    const armor = screen.getByRole("heading", { level: 3, name: "Armor" }).closest("section");
    expect(armor).toHaveTextContent("No armor.");
  });

  it("adds a magic variant as the pair it names, once its base item is picked", async () => {
    const fetchMock = renderList();

    await screen.findByText("Longsword");
    await addFrom("Weapons", "+1", /^\+1 Weapon/);
    const base = screen.getByRole("combobox", { name: "Base item for +1 Weapon" });
    fireEvent.change(base, { target: { value: "dag" } });
    const another = await screen.findByRole("option", { name: /^\+1 Armor/ });
    expect(another).toHaveAttribute("aria-disabled", "true");
    expect(another).toHaveTextContent("Another magic variant, not a base item");
    expect(searchedKinds(fetchMock)).toContain("melee,ranged,ammunition");
    fireEvent.click(screen.getByRole("option", { name: /^Dagger/ }));

    const definition = await written(fetchMock);
    expect(definition.inventory[3]).toMatchObject({
      ref: { name: "Dagger", source: "XPHB" },
      variant: { name: "+1 Weapon", source: "XDMG" },
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByLabelText("Add item to Weapons")).toHaveFocus();
  });

  it("says why a variant refuses the base item picked, and saves nothing", async () => {
    const fetchMock = stubApi({ variantStatus: 409 });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(characterKey("1"), vex());
    render(
      <QueryClientProvider client={client}>
        <ItemList character={vex()} derived={derivedRecord()} />
      </QueryClientProvider>,
    );

    await screen.findByText("Longsword");
    await addFrom("Weapons", "+1", /^\+1 Weapon/);
    await pick("Base item for +1 Weapon", "dag", /^Dagger/);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Dagger cannot take +1 Weapon. This base item does not meet the variant's requirements.",
    );
    expect(fetchMock).not.toHaveBeenCalledWith("/api/characters/1", expect.anything());
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("combobox", { name: "Search items" })).toBeInTheDocument();
  });

  it("adds a refused pair of one group anyway, saving a code that holds no error wording", async () => {
    const fetchMock = stubApi({ variantStatus: 409, refusal: "Reworded by a later release" });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(characterKey("1"), vex());
    render(
      <QueryClientProvider client={client}>
        <ItemList character={vex()} derived={derivedRecord()} />
      </QueryClientProvider>,
    );

    await screen.findByText("Longsword");
    await addFrom("Weapons", "+1", /^\+1 Weapon/);
    await pick("Base item for +1 Weapon", "dag", /^Dagger/);
    fireEvent.click(await screen.findByText("Add anyway"));

    const definition = await written(fetchMock);
    expect(definition.inventory[3]).toMatchObject({
      ref: { name: "Dagger", source: "XPHB" },
      variant: { name: "+1 Weapon", source: "XDMG" },
      variantOverride: { code: "requirements" },
    });
  });

  it("marks an overridden entry with the reason the check gave, as visible text", async () => {
    const reason = "Dagger cannot take +1 Weapon. This base item does not meet the requirements.";
    renderList(derivedRecord(), [{ ...ITEMS[0], overridden: reason }, ITEMS[1]] as SheetItem[]);

    await screen.findByText("Longsword");
    expect(within(row("Longsword")).getByText("Off the rules")).toBeVisible();
    expect(within(row("Longsword")).getByText(reason)).toBeVisible();
    expect(within(row("Cloak of Protection")).queryByText("Off the rules")).toBeNull();
  });

  it("offers no Add anyway where the server refuses the override too", async () => {
    stubApi({ variantStatus: 409, overrideStatus: 409 });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(characterKey("1"), vex());
    render(
      <QueryClientProvider client={client}>
        <ItemList character={vex()} derived={derivedRecord()} />
      </QueryClientProvider>,
    );

    await screen.findByText("Longsword");
    await addFrom("Weapons", "+1", /^\+1 Weapon/);
    await pick("Base item for +1 Weapon", "dag", /^Dagger/);
    fireEvent.click(await screen.findByText("Add anyway"));

    await waitFor(() => expect(screen.queryByText("Add anyway")).not.toBeInTheDocument());
    await screen.findByText(/cannot take \+1 Weapon/);
    expect(screen.getByRole("alert")).toHaveTextContent("cannot take +1 Weapon");
  });

  it("offers no Add anyway for a check that failed", async () => {
    stubApi({ variantStatus: 500 });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(characterKey("1"), vex());
    render(
      <QueryClientProvider client={client}>
        <ItemList character={vex()} derived={derivedRecord()} />
      </QueryClientProvider>,
    );

    await screen.findByText("Longsword");
    await addFrom("Weapons", "+1", /^\+1 Weapon/);
    await pick("Base item for +1 Weapon", "dag", /^Dagger/);

    await screen.findByRole("alert");
    expect(screen.queryByText("Add anyway")).not.toBeInTheDocument();
  });

  it("says a variant check that failed was not a refusal", async () => {
    const fetchMock = stubApi({ variantStatus: 500 });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(characterKey("1"), vex());
    render(
      <QueryClientProvider client={client}>
        <ItemList character={vex()} derived={derivedRecord()} />
      </QueryClientProvider>,
    );

    await screen.findByText("Longsword");
    await addFrom("Weapons", "+1", /^\+1 Weapon/);
    await pick("Base item for +1 Weapon", "dag", /^Dagger/);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Dagger as +1 Weapon could not be checked",
    );
    expect(fetchMock).not.toHaveBeenCalledWith("/api/characters/1", expect.anything());
  });

  it("places an item in a container and takes it out again", async () => {
    const fetchMock = renderList({
      ...derivedRecord(),
      containers: [{ entry: 1, name: "Cloak of Protection", overflow: [] }],
    });

    fireEvent.click(await screen.findByLabelText("Kept in, Longsword"));
    fireEvent.click(screen.getByRole("option", { name: "In Cloak of Protection" }));

    const definition = await written(fetchMock);
    expect(definition.inventory[1].id).toBeTruthy();
    expect(definition.inventory[0].inside).toBe(definition.inventory[1].id);
    expect(screen.queryByRole("combobox", { name: "Kept in, Cloak of Protection" })).toBeNull();
  });

  it("removes an item", async () => {
    const fetchMock = renderList();

    fireEvent.click(await screen.findByLabelText("Remove Cloak of Protection"));

    const definition = await written(fetchMock);
    expect(definition.inventory.map((entry: { ref: { name: string } }) => entry.ref.name)).toEqual([
      "Longsword",
      "Ring of Warmth",
    ]);
  });

  it("names an item without upstream's star, and still removes the entry it names", async () => {
    const [, cloak, ring] = ITEMS as [SheetItem, SheetItem, SheetItem];
    const arrow = { ...cloak, name: "Arrow of Slaying (*)", attuned: false };
    const fetchMock = renderList(derivedRecord(), [arrow, cloak, ring]);

    const remove = await screen.findByLabelText("Remove Arrow of Slaying");
    expect(screen.getByText("Arrow of Slaying")).toBeInTheDocument();
    expect(screen.queryByText(/\(\*\)/)).toBeNull();
    fireEvent.click(remove);

    const definition = await written(fetchMock);
    expect(definition.inventory.map((entry: { ref: { name: string } }) => entry.ref.name)).toEqual([
      "Cloak of Protection",
      "Ring of Warmth",
    ]);
  });

  it("draws the list busy while a row write and its refetch run, and idle once both land", async () => {
    const fetchMock = renderList(
      { ...derivedRecord(), containers: [{ entry: 1, name: "Cloak of Protection", overflow: [] }] },
      undefined,
      { holdFirstPut: true },
    );

    const remove = await screen.findByLabelText("Remove Longsword");
    const list = remove.closest("ul") as HTMLElement;
    expect(list).toHaveAttribute("aria-busy", "false");
    fireEvent.click(remove);
    await waitFor(() => expect(list).toHaveAttribute("aria-busy", "true"));
    const equip = screen.getByLabelText("Equipped, Ring of Warmth");
    expect(equip).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("combobox", { name: "Kept in, Longsword" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    releasePut();

    await written(fetchMock);
    await waitFor(() => expect(list).toHaveAttribute("aria-busy", "false"));
    expect(equip).not.toHaveAttribute("aria-disabled");
  });

  it("drops a row's edit while its rows wait on a refetch, rather than edit the entry that moved up", async () => {
    const fetchMock = stubApi({ refetch: false });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(characterKey("1"), vex());
    function Live() {
      const character = useCharacter("1");
      return character.data ? (
        <ItemList character={character.data} derived={derivedRecord()} />
      ) : null;
    }
    render(
      <QueryClientProvider client={client}>
        <Live />
      </QueryClientProvider>,
    );

    fireEvent.click(await screen.findByLabelText("Remove Longsword"));
    await written(fetchMock);
    const cloak = screen.getByLabelText("Remove Cloak of Protection");
    await waitFor(() => expect(cloak).toHaveAttribute("aria-disabled", "true"));
    fireEvent.click(cloak);

    const puts = fetchMock.mock.calls.filter(([, init]) => init?.method === "PUT");
    expect(puts).toHaveLength(1);
  });

  it("removes one of two entries holding the same item on a double click", async () => {
    const fetchMock = stubApi({ inventory: [ITEMS[0], ITEMS[0]] as SheetItem[] });
    const record = vex();
    const sword = { ref: { name: "Longsword", source: "PHB" }, ...flags };
    const character = {
      ...record,
      definition: { ...record.definition, inventory: [sword, sword] },
    };
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(characterKey("1"), character);
    render(
      <QueryClientProvider client={client}>
        <ItemList character={character} derived={derivedRecord()} />
      </QueryClientProvider>,
    );

    const [remove] = await screen.findAllByLabelText("Remove Longsword");
    fireEvent.click(remove as HTMLElement);
    fireEvent.click(remove as HTMLElement);

    expect((await written(fetchMock)).inventory).toHaveLength(1);
    await waitFor(() => expect(client.isMutating() + client.isFetching()).toBe(0));
    const puts = fetchMock.mock.calls.filter(([, init]) => init?.method === "PUT");
    expect(puts).toHaveLength(1);
  });

  it("keeps row edits working after an item is added while one is saving", async () => {
    const fetchMock = stubApi({ holdFirstPut: true });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(characterKey("1"), vex());
    render(
      <QueryClientProvider client={client}>
        <ItemList character={vex()} derived={derivedRecord()} />
      </QueryClientProvider>,
    );

    fireEvent.click(await screen.findByLabelText("Equipped, Ring of Warmth"));
    await addFrom("Gear", "rope", /^Rope/);
    releasePut();
    await waitFor(() =>
      expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "PUT")).toHaveLength(2),
    );
    await waitFor(() => expect(client.isMutating() + client.isFetching()).toBe(0));

    fireEvent.click(screen.getByLabelText("Remove Longsword"));
    await waitFor(() =>
      expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "PUT")).toHaveLength(3),
    );
  });

  it("keeps the attune toggle where the derived block failed", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    stubApi();
    client.setQueryData(characterKey("1"), vex());
    render(
      <QueryClientProvider client={client}>
        <ItemList character={vex()} derived={undefined} />
      </QueryClientProvider>,
    );

    expect(await screen.findByLabelText("Attuned, Ring of Warmth")).toBeInTheDocument();
  });

  it("changes an item's quantity", async () => {
    const fetchMock = renderList();

    const quantity = await screen.findByLabelText("Longsword quantity");
    expect(quantity).toHaveValue("1");
    fireEvent.change(quantity, { target: { value: "2" } });
    fireEvent.blur(quantity);

    expect((await written(fetchMock)).inventory[0].quantity).toBe(2);
  });

  it("refuses a quantity under one rather than removing the item", async () => {
    const fetchMock = renderList();

    const quantity = await screen.findByLabelText("Longsword quantity");
    fireEvent.change(quantity, { target: { value: "0" } });
    fireEvent.blur(quantity);

    expect(await saveToasts().findByText(/^Longsword quantity: /)).toBeInTheDocument();
    expect(quantity).toHaveAttribute("aria-invalid", "true");
    expect(fetchMock).not.toHaveBeenCalledWith("/api/characters/1", expect.anything());
  });

  it("draws stowed and equipped side by side, a backpack then the type's icon, the current one pressed", async () => {
    renderList(derivedRecord(), [{ ...ITEMS[0], equipped: true } as SheetItem, ...ITEMS.slice(1)]);

    const group = await screen.findByRole("group", { name: "Longsword equip" });
    const parts = within(group).getAllByRole("button");
    expect(parts.map((part) => part.getAttribute("aria-label"))).toEqual([
      "Stowed, Longsword",
      "Equipped, Longsword",
    ]);
    const [stow, equip] = parts as [HTMLElement, HTMLElement];
    expect(stow).toHaveAttribute("aria-pressed", "false");
    expect(stow.querySelector("svg")).toHaveClass("lucide-backpack");
    expect(equip).toHaveAttribute("aria-pressed", "true");
    expect(equip.querySelector("svg")).toHaveClass("lucide-sword");
    expect(screen.getByLabelText("Stowed, Cloak of Protection")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("stows an equipped item from its stowed part", async () => {
    const fetchMock = renderList(derivedRecord(), [
      { ...ITEMS[0], equipped: true } as SheetItem,
      ...ITEMS.slice(1),
    ]);

    fireEvent.click(await screen.findByLabelText("Stowed, Longsword"));

    expect((await written(fetchMock)).inventory[0].equipped).toBe(false);
  });

  it("writes nothing when the pressed part is pressed again", async () => {
    const fetchMock = renderList();

    fireEvent.click(await screen.findByLabelText("Stowed, Longsword"));
    fireEvent.click(await screen.findByLabelText("Equipped, Longsword"));

    expect((await written(fetchMock)).inventory[0].equipped).toBe(true);
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "PUT")).toHaveLength(1);
  });

  describe("a consumable", () => {
    const potion = (quantity: number, carried = true): SheetItem[] => [
      {
        ...ITEMS[0],
        name: "Potion of Healing",
        weapon: null,
        quantity,
        carried,
        type: { abbreviation: "P", name: "Potion" },
      } as SheetItem,
    ];
    const potionEntry = { ref: { name: "Potion of Healing", source: "XDMG" } };
    const puts = (fetchMock: ReturnType<typeof stubApi>) =>
      fetchMock.mock.calls.filter(
        ([url, init]) => url === "/api/characters/1" && init?.method === "PUT",
      );

    it("spends one in a write of its own and announces what is left", async () => {
      const fetchMock = renderList(derivedRecord(), potion(3), {
        firstEntry: { ...potionEntry, quantity: 3 },
      });

      fireEvent.click(await screen.findByLabelText("Use Potion of Healing"));

      expect(await screen.findByText("Used Potion of Healing, 2 left")).toBeInTheDocument();
      expect(puts(fetchMock)).toHaveLength(1);
      expect(puts(fetchMock)[0]?.[1]?.headers).toMatchObject({ "Undo-Entry": "own" });
      expect((await written(fetchMock)).inventory[0].quantity).toBe(2);
    });

    it("removes the entry in the same write when the last is used", async () => {
      const fetchMock = renderList(derivedRecord(), potion(1), { firstEntry: potionEntry });

      fireEvent.click(await screen.findByLabelText("Use Potion of Healing"));

      expect(await screen.findByText("Used Potion of Healing, none left")).toBeInTheDocument();
      expect(puts(fetchMock)).toHaveLength(1);
      expect(puts(fetchMock)[0]?.[1]?.headers).toMatchObject({ "Undo-Entry": "own" });
      const names = (await written(fetchMock)).inventory.map(
        (entry: { ref: { name: string } }) => entry.ref.name,
      );
      expect(names).not.toContain("Potion of Healing");
    });

    it("offers no Use on an item that is not carried", async () => {
      renderList(derivedRecord(), potion(1, false));

      await screen.findByText("Potion of Healing");
      expect(screen.queryByLabelText("Use Potion of Healing")).toBeNull();
    });

    it("offers no Use on a carried item that is not a consumable", async () => {
      renderList(derivedRecord(), [
        { ...(potion(1)[0] as ResolvedItem), type: { abbreviation: "A", name: "Armor" } },
      ]);

      await screen.findByText("Potion of Healing");
      expect(screen.queryByLabelText("Use Potion of Healing")).toBeNull();
    });

    it("offers Use on a homebrew consumable by the same rule", async () => {
      renderList(derivedRecord(), [
        { ...(potion(2)[0] as ResolvedItem), name: "Lucky Draught", homebrewId: "hb-1" },
      ]);

      expect(await screen.findByLabelText("Use Lucky Draught")).toBeInTheDocument();
    });

    it("toasts and announces a use that failed to save, keeping the item", async () => {
      renderList(derivedRecord(), potion(3), { firstEntry: { ...potionEntry, quantity: 3 } });
      const use = await screen.findByLabelText("Use Potion of Healing");
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => json({ error: "disk full" }, 500)),
      );

      fireEvent.click(use);

      expect(await saveToasts().findByText(/Potion of Healing was not used: /)).toBeInTheDocument();
      expect(screen.getByText("Potion of Healing was not used")).toBeInTheDocument();
      expect(screen.queryByText(/^Used Potion of Healing/)).toBeNull();
    });

    it("takes a second Use while the first is still saving as no write", async () => {
      const fetchMock = renderList(derivedRecord(), potion(3), {
        firstEntry: { ...potionEntry, quantity: 3 },
        holdFirstPut: true,
      });
      const use = await screen.findByLabelText("Use Potion of Healing");

      fireEvent.click(use);
      fireEvent.click(use);
      releasePut();

      expect(await screen.findByText("Used Potion of Healing, 2 left")).toBeInTheDocument();
      expect(puts(fetchMock)).toHaveLength(1);
    });
  });

  describe("activating a healing or temporary hit point consumable", () => {
    const drinkable = (name: string, effect: { kind: "heal" | "tempHp"; amount: string }) =>
      [
        {
          ...ITEMS[0],
          name,
          weapon: null,
          quantity: 2,
          type: { abbreviation: "P", name: "Potion" },
          effect,
        } as SheetItem,
      ] satisfies SheetItem[];
    const healing = drinkable("Potion of Healing", { kind: "heal", amount: "2d4+2" });
    const heroism = drinkable("Potion of Heroism", { kind: "tempHp", amount: "10" });
    const entry = (name: string) => ({ ref: { name, source: "DMG" }, quantity: 2 });
    const bothPuts = (fetchMock: ReturnType<typeof stubApi>) =>
      fetchMock.mock.calls.filter(
        ([url, init]) => url === "/api/characters/1/definition-and-state" && init?.method === "PUT",
      );

    it("rolls the amount and writes the use, the healing and the logged roll as one request", async () => {
      const fetchMock = renderList(derivedRecord(), healing, {
        firstEntry: entry("Potion of Healing"),
        edition: "classic",
      });

      fireEvent.click(await screen.findByLabelText("Activate Potion of Healing"));

      expect(
        await screen.findByText(/^Activated Potion of Healing, regained \d+ hit points?, 1 left$/),
      ).toBeInTheDocument();
      expect(bothPuts(fetchMock)).toHaveLength(1);
      const body = JSON.parse(String(bothPuts(fetchMock)[0]?.[1]?.body));
      expect(body.definition.inventory[0].quantity).toBe(1);
      expect(body.roll).toMatchObject({
        type: "healing",
        label: "Potion of Healing",
        origin: "Potion of Healing",
      });
      expect(body.state.turn).toMatchObject({ action: true, bonusAction: false });
    });

    it("takes the dice typed with rolling off, adds the flat bonus and logs no roll", async () => {
      setRolling(false);
      const fetchMock = renderList(derivedRecord(), healing, {
        firstEntry: entry("Potion of Healing"),
        edition: "classic",
      });
      const activate = await screen.findByLabelText("Activate Potion of Healing");
      expect(activate).toHaveAttribute("aria-disabled", "true");

      fireEvent.change(screen.getByRole("spinbutton", { name: "Potion of Healing result" }), {
        target: { value: "5" },
      });
      fireEvent.click(activate);

      expect(
        await screen.findByText("Activated Potion of Healing, regained 7 hit points, 1 left"),
      ).toBeInTheDocument();
      const body = JSON.parse(String(bothPuts(fetchMock)[0]?.[1]?.body));
      expect(body.roll).toBeUndefined();
    });

    it("still lists an item whose amount does not parse, with rolling off", async () => {
      setRolling(false);
      renderList(derivedRecord(), drinkable("Potion of Healing", { kind: "heal", amount: "??" }), {
        firstEntry: entry("Potion of Healing"),
        edition: "classic",
      });

      expect(await screen.findByLabelText("Activate Potion of Healing")).toBeInTheDocument();
      expect(
        screen.queryByRole("spinbutton", { name: "Potion of Healing result" }),
      ).not.toBeInTheDocument();

      fireEvent.click(screen.getByLabelText("Activate Potion of Healing"));
      expect(
        await saveToasts().findByText(/Potion of Healing was not activated: /),
      ).toBeInTheDocument();
    });

    it("applies a flat temporary hit point amount without a roll", async () => {
      const fetchMock = renderList(derivedRecord(), heroism, {
        firstEntry: entry("Potion of Heroism"),
      });

      fireEvent.click(await screen.findByLabelText("Activate Potion of Heroism"));

      expect(
        await screen.findByText(
          "Activated Potion of Heroism, gained 10 temporary hit points, 1 left",
        ),
      ).toBeInTheDocument();
      const body = JSON.parse(String(bothPuts(fetchMock)[0]?.[1]?.body));
      expect(body.state.hitPoints.temporary).toBe(10);
      expect(body.roll).toBeUndefined();
    });

    it("restores the maximum and rolls nothing where the house rule says so", async () => {
      const fetchMock = renderList(derivedRecord(), healing, {
        firstEntry: entry("Potion of Healing"),
        houseRules: { maximumPotionHealing: true },
      });

      fireEvent.click(await screen.findByLabelText("Activate Potion of Healing"));

      expect(
        await screen.findByText("Activated Potion of Healing, regained 10 hit points, 1 left"),
      ).toBeInTheDocument();
      expect(JSON.parse(String(bothPuts(fetchMock)[0]?.[1]?.body)).roll).toBeUndefined();
    });

    it("spends the bonus action an edition-one character's rules print, with no house rule", async () => {
      const fetchMock = renderList(derivedRecord(), heroism, {
        firstEntry: entry("Potion of Heroism"),
      });

      fireEvent.click(await screen.findByLabelText("Activate Potion of Heroism"));

      await screen.findByText(/^Activated Potion of Heroism/);
      const body = JSON.parse(String(bothPuts(fetchMock)[0]?.[1]?.body));
      expect(body.state.turn).toMatchObject({ action: false, bonusAction: true });
    });

    it("spends the bonus action instead where the house rule says so", async () => {
      const fetchMock = renderList(derivedRecord(), heroism, {
        firstEntry: entry("Potion of Heroism"),
        edition: "classic",
        houseRules: { potionBonusAction: true },
      });

      fireEvent.click(await screen.findByLabelText("Activate Potion of Heroism"));

      await screen.findByText(/^Activated Potion of Heroism/);
      const body = JSON.parse(String(bothPuts(fetchMock)[0]?.[1]?.body));
      expect(body.state.turn).toMatchObject({ action: false, bonusAction: true });
    });

    it("offers Activate and no Use on a consumable with a recorded effect", async () => {
      renderList(derivedRecord(), healing, { firstEntry: entry("Potion of Healing") });

      await screen.findByLabelText("Activate Potion of Healing");
      expect(screen.queryByLabelText("Use Potion of Healing")).toBeNull();
    });

    it("offers Use and no Activate on a consumable with no recorded effect", async () => {
      renderList(derivedRecord(), [{ ...healing[0], effect: undefined } as SheetItem], {
        firstEntry: entry("Potion of Healing"),
      });

      await screen.findByLabelText("Use Potion of Healing");
      expect(screen.queryByLabelText("Activate Potion of Healing")).toBeNull();
    });

    it("disables Activate while the derived sheet is unavailable, writing nothing", async () => {
      const fetchMock = renderList(null, healing, { firstEntry: entry("Potion of Healing") });

      const button = await screen.findByLabelText("Activate Potion of Healing");
      expect(button).toHaveAttribute("aria-disabled", "true");
      fireEvent.click(button);
      expect(bothPuts(fetchMock)).toEqual([]);
    });

    it("spends one of the item when an activation that does not consume it also heals", async () => {
      const both = [
        {
          ...ITEMS[0],
          name: "Gem of Seeing",
          source: "DMG",
          weapon: null,
          quantity: 2,
          requiresAttunement: false,
          charges: { max: 3, printedMax: 3, recharge: "dawn", regains: { kind: "all" } },
          effect: { kind: "heal", amount: "5" },
        } as SheetItem,
      ];
      const fetchMock = renderList(derivedRecord(), both, {
        firstEntry: { ref: { name: "Gem of Seeing", source: "DMG" }, quantity: 2 },
        edition: "classic",
      });

      fireEvent.click(await screen.findByLabelText("Activate Gem of Seeing"));

      await screen.findByText(/, 1 left$/);
      const body = JSON.parse(String(bothPuts(fetchMock)[0]?.[1]?.body));
      expect(body.definition.inventory[0].quantity).toBe(1);
      expect(body.definition.inventory[0].id).toEqual(expect.any(String));
      expect(body.state.itemCharges).toEqual([
        { id: body.definition.inventory[0].id, expended: 1 },
      ]);
    });

    it("offers Use on a carried consumable whose activation is blocked", async () => {
      renderList(
        derivedRecord(),
        [
          {
            ...ITEMS[0],
            name: "Boots of Speed",
            source: "DMG",
            weapon: null,
            quantity: 2,
            equipped: false,
            attuned: false,
            requiresAttunement: true,
            type: { abbreviation: "P", name: "Potion" },
          } as SheetItem,
        ],
        { firstEntry: { ref: { name: "Boots of Speed", source: "DMG" }, quantity: 2 } },
      );

      await screen.findByLabelText("Use Boots of Speed");
      expect(screen.queryByLabelText("Activate Boots of Speed")).toBeNull();
    });
  });

  describe("using an item's effect on the character", () => {
    const seeing = (flags: object = {}): SheetItem[] => [
      {
        ...ITEMS[0],
        name: "Gem of Seeing",
        source: "DMG",
        weapon: null,
        requiresAttunement: false,
        charges: { max: 3, printedMax: 3, recharge: "dawn", regains: { kind: "all" } },
        ...flags,
      } as SheetItem,
    ];
    const fire = (): SheetItem[] => [
      {
        ...ITEMS[0],
        name: "Potion of Fire Resistance",
        source: "DMG",
        weapon: null,
        quantity: 2,
        type: { abbreviation: "P", name: "Potion" },
      } as SheetItem,
    ];
    const boots = (flags: object): SheetItem[] => [
      {
        ...ITEMS[0],
        name: "Boots of Speed",
        source: "DMG",
        weapon: null,
        requiresAttunement: true,
        ...flags,
      } as SheetItem,
    ];
    const bothPuts = (fetchMock: ReturnType<typeof stubApi>) =>
      fetchMock.mock.calls
        .filter(
          ([url, init]) =>
            url === "/api/characters/1/definition-and-state" && init?.method === "PUT",
        )
        .map(([, init]) => JSON.parse(String(init?.body)));

    it("starts the effect and spends the charge in one request, giving the entry its id", async () => {
      const fetchMock = renderList(derivedRecord(), seeing(), {
        firstEntry: { ref: { name: "Gem of Seeing", source: "DMG" } },
      });

      fireEvent.click(await screen.findByLabelText("Activate Gem of Seeing"));

      expect(
        await screen.findByText("Activated Gem of Seeing, Gem of Seeing running on you"),
      ).toBeInTheDocument();
      const [body, ...rest] = bothPuts(fetchMock);
      expect(rest).toEqual([]);
      const id = body.definition.inventory[0].id;
      expect(id).toEqual(expect.any(String));
      expect(body.state.itemCharges).toEqual([{ id, expended: 1 }]);
      expect(body.state.activeEffects).toEqual([
        { name: "Gem of Seeing", item: { name: "Gem of Seeing", source: "DMG" } },
      ]);
    });

    it("uses a consumable up with the effect it starts", async () => {
      const fetchMock = renderList(derivedRecord(), fire(), {
        firstEntry: { ref: { name: "Potion of Fire Resistance", source: "DMG" }, quantity: 2 },
      });

      fireEvent.click(await screen.findByLabelText("Activate Potion of Fire Resistance"));

      await screen.findByText(/^Activated Potion of Fire Resistance/);
      const [body] = bothPuts(fetchMock);
      expect(body.definition.inventory[0].quantity).toBe(1);
      expect(body.state.activeEffects[0]).toMatchObject({ name: "Potion of Fire Resistance" });
    });

    it("offers worn gear its Activate only while it is worn and attuned", async () => {
      renderList(derivedRecord(), boots({ equipped: true, attuned: false }));
      await screen.findByText("Boots of Speed");
      expect(screen.queryByLabelText("Activate Boots of Speed")).toBeNull();
    });

    it("offers it once the gear is worn and attuned", async () => {
      renderList(derivedRecord(), boots({ equipped: true, attuned: true }));
      expect(await screen.findByLabelText("Activate Boots of Speed")).toBeInTheDocument();
    });

    it("offers none on an item that records no effect", async () => {
      renderList();
      await screen.findByText("Longsword");
      expect(screen.queryByLabelText("Activate Longsword")).toBeNull();
    });

    it("toasts a use the item cannot pay, writing nothing", async () => {
      const fetchMock = renderList(derivedRecord(), seeing({ charges: null }), {
        firstEntry: { ref: { name: "Gem of Seeing", source: "DMG" } },
      });

      fireEvent.click(await screen.findByLabelText("Activate Gem of Seeing"));

      expect(
        await saveToasts().findByText(
          /Gem of Seeing was not activated: Gem of Seeing counts no charges/,
        ),
      ).toBeInTheDocument();
      expect(bothPuts(fetchMock)).toEqual([]);
    });
  });

  describe("an item's charges", () => {
    const wand = (): SheetItem[] => [
      {
        ...ITEMS[0],
        name: "Wand of Wonder",
        weapon: null,
        charges: {
          max: 7,
          printedMax: 7,
          recharge: "dawn",
          regains: { kind: "roll", notation: "1d6 + 1" },
        },
      } as SheetItem,
    ];
    const stateWrites = (fetchMock: ReturnType<typeof stubApi>) =>
      fetchMock.mock.calls
        .filter(([url, init]) => url === "/api/characters/1/state" && init?.method === "PUT")
        .map(([, init]) => JSON.parse(String(init?.body)));
    const definitionWrites = (fetchMock: ReturnType<typeof stubApi>) =>
      fetchMock.mock.calls.filter(
        ([url, init]) => url === "/api/characters/1" && init?.method === "PUT",
      );

    it("shows what is left against the maximum and when the item recharges", async () => {
      renderList(derivedRecord(), wand());
      expect(await screen.findByText(/7 \/ 7 charges/)).toHaveTextContent("recharges at dawn");
    });

    it("spends a charge in one state write and announces it, then restores it", async () => {
      const fetchMock = renderList(derivedRecord(), wand(), { firstEntry: { id: "wand" } });
      fireEvent.click(await screen.findByLabelText("Spend a charge of Wand of Wonder"));

      expect(await screen.findByText("Wand of Wonder: 6 of 7 charges left.")).toBeInTheDocument();
      expect(stateWrites(fetchMock)).toEqual([
        expect.objectContaining({ itemCharges: [{ id: "wand", expended: 1 }] }),
      ]);
      expect(definitionWrites(fetchMock)).toHaveLength(0);

      fireEvent.click(screen.getByLabelText("Restore a charge of Wand of Wonder"));
      await waitFor(() => expect(stateWrites(fetchMock)).toHaveLength(2));
      expect(stateWrites(fetchMock)[1]?.itemCharges).toEqual([]);
    });

    it("gives an entry with no id one in the same write as its first spent charge", async () => {
      const fetchMock = renderList(derivedRecord(), wand());
      fireEvent.click(await screen.findByLabelText("Spend a charge of Wand of Wonder"));

      expect(await screen.findByText("Wand of Wonder: 6 of 7 charges left.")).toBeInTheDocument();
      const both = fetchMock.mock.calls.filter(
        ([url, init]) => url === "/api/characters/1/definition-and-state" && init?.method === "PUT",
      );
      expect(both).toHaveLength(1);
      const body = JSON.parse(String(both[0]?.[1]?.body));
      const id = body.definition.inventory[0].id;
      expect(id).toEqual(expect.any(String));
      expect(body.state.itemCharges).toEqual([{ id, expended: 1 }]);
      expect(definitionWrites(fetchMock)).toHaveLength(0);
      expect(stateWrites(fetchMock)).toHaveLength(0);
    });

    it("keeps a restore unavailable while nothing is spent", async () => {
      renderList(derivedRecord(), wand());
      expect(await screen.findByLabelText("Restore a charge of Wand of Wonder")).toHaveAttribute(
        "aria-disabled",
        "true",
      );
    });

    it("saves the table's own maximum on the entry, and clears it at the printed one", async () => {
      const fetchMock = renderList(derivedRecord(), wand());
      const max = await screen.findByLabelText("Wand of Wonder maximum charges");
      fireEvent.change(max, { target: { value: "10" } });
      fireEvent.blur(max);

      expect((await written(fetchMock)).inventory[0].chargesMax).toBe(10);
    });
  });

  describe("heavy armor equipped during a rage", () => {
    const plate = (): SheetItem[] => [
      {
        ...ITEMS[0],
        name: "Plate Armor",
        weapon: null,
        armor: { category: "heavy", armorClass: 18 },
      } as SheetItem,
    ];
    const stateWrites = (fetchMock: ReturnType<typeof stubApi>) =>
      fetchMock.mock.calls.filter(
        ([url, init]) => url === "/api/characters/1/state" && init?.method === "PUT",
      );

    it("ends the rage", async () => {
      const fetchMock = renderList(derivedRecord(), plate(), { running: ["Rage"] });
      await screen.findByText("Plate Armor");
      await waitFor(() =>
        expect(fetchMock).toHaveBeenCalledWith("/api/characters/1/state", undefined),
      );

      fireEvent.click(await screen.findByLabelText("Equipped, Plate Armor"));

      await waitFor(() => expect(stateWrites(fetchMock)).toHaveLength(1));
      expect(JSON.parse(String(stateWrites(fetchMock)[0]?.[1]?.body)).activeEffects).toEqual([]);
    });

    const failPut = (fetchMock: ReturnType<typeof stubApi>, target: string) =>
      vi.stubGlobal(
        "fetch",
        vi.fn(async (input: RequestInfo | URL, init?: RequestInit) =>
          String(input) === target && init?.method === "PUT"
            ? json({ error: "disk full" }, 500)
            : fetchMock(input, init),
        ),
      );

    it("toasts a rage that failed to end", async () => {
      const fetchMock = renderList(derivedRecord(), plate(), { running: ["Rage"] });
      await screen.findByText("Plate Armor");
      await waitFor(() =>
        expect(fetchMock).toHaveBeenCalledWith("/api/characters/1/state", undefined),
      );
      failPut(fetchMock, "/api/characters/1/state");

      fireEvent.click(await screen.findByLabelText("Equipped, Plate Armor"));

      expect(
        await saveToasts().findByText("Effects: Couldn't end Rage: disk full"),
      ).toBeInTheDocument();
    });

    it("keeps a failed end's toast up when a shield ends nothing next", async () => {
      const items = [
        ...plate(),
        { ...plate()[0], name: "Wooden Shield", armor: { category: "shield", armorClass: 2 } },
      ] as SheetItem[];
      const fetchMock = renderList(derivedRecord(), items, { running: ["Rage"] });
      await screen.findByText("Plate Armor");
      await waitFor(() =>
        expect(fetchMock).toHaveBeenCalledWith("/api/characters/1/state", undefined),
      );
      failPut(fetchMock, "/api/characters/1/state");

      fireEvent.click(await screen.findByLabelText("Equipped, Plate Armor"));
      await saveToasts().findByText("Effects: Couldn't end Rage: disk full");
      fireEvent.click(await screen.findByLabelText("Equipped, Wooden Shield"));

      await waitFor(() =>
        expect(
          fetchMock.mock.calls.filter(
            ([url, init]) => url === "/api/characters/1" && init?.method === "PUT",
          ),
        ).toHaveLength(2),
      );
      expect(saveToasts().getByText("Effects: Couldn't end Rage: disk full")).toBeInTheDocument();
    });

    it("keeps the rage when the armor failed to save", async () => {
      const fetchMock = renderList(derivedRecord(), plate(), { running: ["Rage"] });
      await screen.findByText("Plate Armor");
      await waitFor(() =>
        expect(fetchMock).toHaveBeenCalledWith("/api/characters/1/state", undefined),
      );
      failPut(fetchMock, "/api/characters/1");

      fireEvent.click(await screen.findByLabelText("Equipped, Plate Armor"));

      await saveToasts().findByText("Inventory: Couldn't save: disk full");
      expect(stateWrites(fetchMock)).toHaveLength(0);
    });

    it("leaves a character who is not raging alone", async () => {
      const fetchMock = renderList(derivedRecord(), plate());
      await screen.findByText("Plate Armor");
      await waitFor(() =>
        expect(fetchMock).toHaveBeenCalledWith("/api/characters/1/state", undefined),
      );

      fireEvent.click(await screen.findByLabelText("Equipped, Plate Armor"));

      expect((await written(fetchMock)).inventory[0].equipped).toBe(true);
      expect(stateWrites(fetchMock)).toHaveLength(0);
    });
  });

  describe("a shield equipped during Bladesong", () => {
    const shield = (): SheetItem[] => [
      {
        ...ITEMS[0],
        name: "Wooden Shield",
        weapon: null,
        armor: { category: "shield", armorClass: 2 },
      } as SheetItem,
    ];
    const bladesinger = (): CharacterDerived => ({
      ...derivedRecord(),
      startableFeatures: [
        {
          name: "Bladesong",
          source: "TCE",
          endsOn: ["incapacitated", "medium", "heavy", "shield"],
          blockedBy: null,
        },
        { name: "Empty Body", source: "PHB", endsOn: [], blockedBy: null },
      ],
    });

    it("ends Bladesong and leaves an effect the shield does not end", async () => {
      const fetchMock = renderList(bladesinger(), shield(), {
        running: ["Bladesong", "Empty Body"],
      });
      await screen.findByText("Wooden Shield");
      await waitFor(() =>
        expect(fetchMock).toHaveBeenCalledWith("/api/characters/1/state", undefined),
      );

      fireEvent.click(await screen.findByLabelText("Equipped, Wooden Shield"));

      await waitFor(() =>
        expect(
          fetchMock.mock.calls.filter(
            ([url, init]) => url === "/api/characters/1/state" && init?.method === "PUT",
          ),
        ).toHaveLength(1),
      );
      const write = fetchMock.mock.calls.find(
        ([url, init]) => url === "/api/characters/1/state" && init?.method === "PUT",
      );
      expect(JSON.parse(String(write?.[1]?.body)).activeEffects).toEqual([{ name: "Empty Body" }]);
    });

    it("raises no toast where no feature's effect ends in a shield, though the state is unread", async () => {
      const fetchMock = stubApi({ inventory: shield() });
      vi.stubGlobal(
        "fetch",
        vi.fn(async (input: RequestInfo | URL, init?: RequestInit) =>
          String(input) === "/api/characters/1/state"
            ? json({ error: "disk full" }, 500)
            : fetchMock(input, init),
        ),
      );
      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const character = vex();
      client.setQueryData(characterKey(character.id), character);
      render(
        <QueryClientProvider client={client}>
          <ItemList character={character} derived={derivedRecord()} />
          <SaveToasts />
        </QueryClientProvider>,
      );

      fireEvent.click(await screen.findByLabelText("Equipped, Wooden Shield"));

      expect((await written(fetchMock)).inventory[0].equipped).toBe(true);
      expect(saveToasts().queryByText(/^Effects:/)).toBeNull();
    });
  });

  describe("a weapon or armor the character lacks proficiency with", () => {
    const unproficient = (): CharacterDerived => ({
      ...derivedRecord(),
      unproficientItems: [{ entry: 0, requires: "Martial weapons" }],
    });

    it("equips as printed", async () => {
      const fetchMock = renderList(unproficient());

      fireEvent.click(await screen.findByLabelText("Equipped, Longsword"));

      expect((await written(fetchMock)).inventory[0].equipped).toBe(true);
    });

    it("locks a stowed item's equip under the house rule, naming the proficiency it lacks", async () => {
      const fetchMock = renderList(unproficient(), undefined, {
        houseRules: { requireEquipProficiency: true },
      });

      const equip = await screen.findByLabelText("Equipped, Longsword");
      const stow = screen.getByLabelText("Stowed, Longsword");
      for (const part of [equip, stow]) {
        expect(part).toHaveAttribute("aria-disabled", "true");
        expect(part).toHaveAccessibleDescription("Requires Martial weapons proficiency.");
      }
      expect(stow).toHaveAttribute("aria-pressed", "true");
      expect(stow).toHaveClass("bg-muted");
      fireEvent.click(equip);
      expect(document.getElementById(equip.getAttribute("aria-describedby") ?? "")).not.toHaveClass(
        "sr-only",
      );
      expect(
        screen.getByRole("button", { name: "Equipped, Cloak of Protection" }),
      ).not.toHaveAttribute("aria-disabled");
      expect(fetchMock).not.toHaveBeenCalledWith("/api/characters/1", expect.anything());
    });

    it("stows an item already equipped under the house rule", async () => {
      const fetchMock = renderList(
        unproficient(),
        [{ ...ITEMS[0], equipped: true } as SheetItem, ...ITEMS.slice(1)],
        { houseRules: { requireEquipProficiency: true } },
      );

      fireEvent.click(await screen.findByLabelText("Stowed, Longsword"));

      expect((await written(fetchMock)).inventory[0].equipped).toBe(false);
    });
  });

  it("carries an item it equips", async () => {
    const fetchMock = renderList();

    fireEvent.click(await screen.findByLabelText("Equipped, Ring of Warmth"));

    expect((await written(fetchMock)).inventory[2]).toMatchObject({
      equipped: true,
      carried: true,
    });
  });

  it("attunes an item while a slot is free, and ends attunement", async () => {
    const fetchMock = renderList();

    await screen.findByText("Ring of Warmth");
    const ring = within(row("Ring of Warmth"));
    fireEvent.click(ring.getByLabelText("Attuned, Ring of Warmth"));
    expect((await written(fetchMock)).inventory[2].attuned).toBe(true);

    const cloak = within(row("Cloak of Protection"));
    expect(cloak.getByLabelText("Attuned, Cloak of Protection")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(within(row("Longsword")).queryByRole("button", { name: /^Attuned/ })).toBeNull();
  });

  it("attunes past the slots rather than refusing", async () => {
    const fetchMock = renderList({
      ...derivedRecord(),
      attunementSlots: { computed: 3, manual: 1, terms: [] },
    });

    await screen.findByText("Ring of Warmth");
    fireEvent.click(within(row("Ring of Warmth")).getByLabelText("Attuned, Ring of Warmth"));

    expect((await written(fetchMock)).inventory[2].attuned).toBe(true);
  });

  describe("picks the wearer makes", () => {
    const offering = (offers: Partial<ResolvedItem["offers"]> = {}): SheetItem[] =>
      [
        {
          ...ITEMS[0],
          offers: { abilities: null, proficiency: false, language: false, ...offers },
        },
        ...ITEMS.slice(1),
      ] as SheetItem[];
    const scores: Partial<ResolvedItem["offers"]> = {
      abilities: { from: ["str", "dex"], count: 1 },
    };

    it("offers nothing on an item that offers no pick", async () => {
      renderList();

      await screen.findByText("Longsword");
      expect(within(row("Longsword")).queryByLabelText(/^Proficiency, /)).toBeNull();
      expect(within(row("Longsword")).queryByRole("button", { name: /^Raises/ })).toBeNull();
    });

    it("replaces a score pick past the count", async () => {
      const fetchMock = renderList(derivedRecord(), offering(scores), {
        firstEntry: { abilityPicks: ["str"] },
      });

      await screen.findByText("Longsword");
      fireEvent.click(within(row("Longsword")).getByRole("button", { name: /Raises, Longsword/ }));
      fireEvent.click(screen.getByRole("checkbox", { name: "Dexterity" }));
      await waitFor(async () =>
        expect((await written(fetchMock)).inventory[0].abilityPicks).toEqual(["dex"]),
      );
    });

    it("clears a score pick", async () => {
      const fetchMock = renderList(derivedRecord(), offering(scores), {
        firstEntry: { abilityPicks: ["str"] },
      });

      await screen.findByText("Longsword");
      fireEvent.click(within(row("Longsword")).getByRole("button", { name: /Raises, Longsword/ }));
      fireEvent.click(screen.getByRole("button", { name: "Clear scores" }));
      await waitFor(async () =>
        expect((await written(fetchMock)).inventory[0]).not.toHaveProperty("abilityPicks"),
      );
    });

    it("stores a proficiency pick, and an emptied field clears it", async () => {
      const fetchMock = renderList(derivedRecord(), offering({ proficiency: true }));

      const field = await screen.findByLabelText("Proficiency, Longsword");
      fireEvent.change(field, { target: { value: "Longbow" } });
      fireEvent.blur(field);
      expect((await written(fetchMock)).inventory[0].proficiencyPick).toBe("Longbow");
    });

    it("clears a proficiency pick", async () => {
      const fetchMock = renderList(derivedRecord(), offering({ proficiency: true }), {
        firstEntry: { proficiencyPick: "Longbow" },
      });

      const field = await screen.findByLabelText("Proficiency, Longsword");
      expect(field).toHaveValue("Longbow");
      fireEvent.change(field, { target: { value: "" } });
      fireEvent.blur(field);
      await waitFor(async () =>
        expect((await written(fetchMock)).inventory[0]).not.toHaveProperty("proficiencyPick"),
      );
    });

    it("stores a language pick from the catalog", async () => {
      const fetchMock = renderList(derivedRecord(), offering({ language: true }));

      await screen.findByText("Longsword");
      await pick("Language, Longsword", "elv", /^Elvish/);

      expect((await written(fetchMock)).inventory[0].languagePick).toEqual({
        name: "Elvish",
        source: "XPHB",
      });
    });

    it("removes a language pick", async () => {
      const fetchMock = renderList(derivedRecord(), offering({ language: true }), {
        firstEntry: { languagePick: { name: "Elvish", source: "XPHB" } },
      });

      fireEvent.click(await screen.findByLabelText("Remove Elvish"));

      await waitFor(async () =>
        expect((await written(fetchMock)).inventory[0]).not.toHaveProperty("languagePick"),
      );
    });
  });

  it("toasts a change that failed to save, with Retry", async () => {
    renderList();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json({ error: "disk full" }, 500)),
    );

    fireEvent.click(await screen.findByLabelText("Remove Longsword"));
    expect(
      await saveToasts().findByText("Inventory: Couldn't save: disk full"),
    ).toBeInTheDocument();
    expect(saveToasts().getByRole("button", { name: /^Retry / })).toBeInTheDocument();
  });

  describe("filters", () => {
    const FILTERED: SheetItem[] = [
      ...ITEMS,
      {
        ...(ITEMS[0] as ResolvedItem),
        name: "Dagger",
        weapon: {
          category: "simple",
          damage: { dice: "1d4", type: "piercing" },
          bonus: { attack: 0, damage: 0 },
        },
      },
      {
        ...(ITEMS[0] as ResolvedItem),
        name: "Chain Mail",
        type: { abbreviation: "HA", name: "Heavy Armor" },
        weapon: null,
        armor: { category: "heavy", armorClass: 16 },
      },
    ];
    const weapons = () =>
      screen.getByRole("heading", { level: 3, name: "Weapons" }).closest("section") as HTMLElement;
    const armor = () =>
      screen.getByRole("heading", { level: 3, name: "Armor" }).closest("section") as HTMLElement;
    const gearCard = () =>
      screen.getByRole("heading", { level: 3, name: "Gear" }).closest("section") as HTMLElement;
    const open = (card: string) =>
      fireEvent.click(screen.getByRole("button", { name: new RegExp(`^Filter ${card}`) }));
    async function addPick(facet: string, option: string) {
      fireEvent.click(screen.getByRole("combobox", { name: `Add ${facet}` }));
      fireEvent.click(await screen.findByRole("option", { name: option }));
    }

    it("narrows a card to rows matching every facet, any pick within one, and badges the button", async () => {
      renderList(undefined, FILTERED);
      await screen.findByText("Longsword");

      open("Weapons");
      expect(screen.getAllByText("Showing all", { selector: "p" })).toHaveLength(2);
      await addPick("weapon class", "Simple");
      expect(within(weapons()).queryByText("Longsword")).toBeNull();
      expect(within(weapons()).getByText("Dagger")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Filter Weapons (1 active)" })).toBeInTheDocument();

      await addPick("weapon class", "Martial");
      expect(within(weapons()).getByText("Longsword")).toBeInTheDocument();
      await addPick("damage type", "Piercing");
      expect(within(weapons()).queryByText("Longsword")).toBeNull();
      expect(within(weapons()).getByText("Dagger")).toBeInTheDocument();
      expect(screen.queryByRole("option", { name: "Simple" })).toBeNull();
    });

    it("offers a picked option no more, and removes a chip by its ×", async () => {
      renderList(undefined, FILTERED);
      await screen.findByText("Longsword");

      open("Weapons");
      await addPick("weapon class", "Simple");
      fireEvent.click(screen.getByRole("combobox", { name: "Add weapon class" }));
      expect(screen.queryByRole("option", { name: "Simple" })).toBeNull();
      fireEvent.keyDown(screen.getByRole("combobox", { name: "Add weapon class" }), {
        key: "Escape",
      });
      fireEvent.click(screen.getByRole("button", { name: "Remove Simple" }));
      expect(screen.getAllByText("Showing all", { selector: "p" })).toHaveLength(2);
      expect(within(weapons()).getByText("Longsword")).toBeInTheDocument();
    });

    it("says nothing matches, apart from an empty card's own note", async () => {
      renderList(undefined, FILTERED);
      await screen.findByText("Longsword");

      open("Weapons");
      await addPick("weapon class", "Simple");
      await addPick("damage type", "Slashing");
      expect(weapons()).toHaveTextContent("Nothing matches the filter.");
      expect(armor()).not.toHaveTextContent("Nothing matches the filter.");
    });

    it("puts Filter immediately left of Add item at the header's far end", async () => {
      renderList(undefined, FILTERED);
      await screen.findByText("Longsword");

      const buttons = within(weapons()).getAllByRole("button", { name: /^(Filter|Add item)/ });
      expect(buttons.map((button) => button.textContent)).toEqual(["Filter", "Add item"]);
      expect(buttons[0]?.parentElement?.nextElementSibling).toBe(buttons[1]);
      expect(buttons[1]?.nextElementSibling).toBeNull();
    });

    it("keeps the empty note on a card with no rows", async () => {
      renderList(undefined, ITEMS);
      await screen.findByText("Longsword");
      expect(armor()).toHaveTextContent("No armor.");
    });

    it("resets every facet at once", async () => {
      renderList(undefined, FILTERED);
      await screen.findByText("Longsword");

      open("Weapons");
      await addPick("weapon class", "Simple");
      await addPick("damage type", "Piercing");
      fireEvent.click(screen.getByRole("button", { name: "Reset" }));
      expect(screen.getAllByText("Showing all", { selector: "p" })).toHaveLength(2);
      expect(within(weapons()).getByText("Longsword")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Filter Weapons" })).toBeInTheDocument();
    });

    it("filters Armor and Gear by their own facets", async () => {
      const gear = (name: string, category: string): ResolvedItem => ({
        ...(ITEMS[0] as ResolvedItem),
        name,
        type: { abbreviation: "G", name: category },
        weapon: null,
      });
      renderList(undefined, [
        ...FILTERED,
        {
          ...(ITEMS[0] as ResolvedItem),
          name: "Leather",
          type: { abbreviation: "LA", name: "Light Armor" },
          weapon: null,
          armor: { category: "light", armorClass: 11 },
        },
        gear("Rope", "Adventuring Gear"),
        gear("Lute", "Instrument"),
      ]);
      await screen.findByText("Longsword");

      open("Armor");
      await addPick("armor class", "Heavy");
      expect(within(armor()).getByText("Chain Mail")).toBeInTheDocument();
      expect(within(armor()).queryByText("Leather")).toBeNull();

      open("Gear");
      await addPick("category", "Instrument");
      expect(within(gearCard()).getByText("Lute")).toBeInTheDocument();
      expect(within(gearCard()).queryByText("Rope")).toBeNull();
    });

    it("closes on Escape with focus back on the Filter button", async () => {
      renderList(undefined, FILTERED);
      await screen.findByText("Longsword");

      const button = screen.getByRole("button", { name: "Filter Weapons" });
      button.focus();
      fireEvent.click(button);
      const select = screen.getByRole("combobox", { name: "Add weapon class" });
      select.focus();
      fireEvent.keyDown(select, { key: "ArrowDown" });
      fireEvent.keyDown(select, { key: "ArrowDown" });
      fireEvent.keyDown(select, { key: "Enter" });
      expect(screen.getByRole("button", { name: "Remove Martial" })).toBeInTheDocument();

      fireEvent.keyDown(screen.getByRole("button", { name: "Remove Martial" }), { key: "Escape" });
      expect(screen.queryByRole("group", { name: "Weapons filter" })).toBeNull();
      expect(screen.getByRole("button", { name: "Filter Weapons (1 active)" })).toHaveFocus();
    });

    it("edits a filtered row as it does unfiltered", async () => {
      const fetchMock = renderList(undefined, FILTERED);
      await screen.findByText("Longsword");

      open("Weapons");
      await addPick("weapon class", "Martial");
      const quantity = screen.getByLabelText("Longsword quantity");
      fireEvent.change(quantity, { target: { value: "2" } });
      fireEvent.blur(quantity);
      expect((await written(fetchMock)).inventory[0].quantity).toBe(2);
    });

    it("shows every card unfiltered after a remount", async () => {
      renderList(undefined, FILTERED);
      await screen.findByText("Longsword");
      open("Weapons");
      await addPick("weapon class", "Simple");
      expect(within(weapons()).queryByText("Longsword")).toBeNull();

      cleanup();
      renderList(undefined, FILTERED);
      await screen.findByText("Longsword");
      expect(screen.getByRole("button", { name: "Filter Weapons" })).toBeInTheDocument();
      expect(within(weapons()).getByText("Dagger")).toBeInTheDocument();
    });
  });
});
