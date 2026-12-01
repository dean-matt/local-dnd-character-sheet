import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { stubFetchByUrl } from "../test/stubFetch.ts";
import { CatalogDetail } from "./CatalogDetail.tsx";
import { RollingCreature, RollingFor, RollingSpell } from "./rollerContext.ts";

function renderAt(address: string) {
  const onClose = vi.fn();
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <CatalogDetail address={address} onClose={onClose} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return onClose;
}

/** Waits on the dialog's title element, which names it, where `findByRole("dialog")` re-walks the page on every change. */
const dialogNamed = (name: string) =>
  waitFor(() => {
    const open = document.querySelector("dialog[open]");
    const title = document.getElementById(open?.getAttribute("aria-labelledby") ?? "");
    expect(title).toHaveTextContent(name);
  });

const fireball = {
  name: "Fireball",
  source: "PHB",
  edition: "classic",
  level: 3,
  school: "V",
  concentration: false,
  ritual: false,
  json: {
    name: "Fireball",
    source: "PHB",
    level: 3,
    school: "V",
    duration: [{ type: "instant" }],
    entries: [
      "A {@b bright} streak.",
      {
        type: "entries",
        name: "Blast",
        entries: [{ type: "entries", name: "Nested", entries: [] }],
      },
    ],
    entriesHigherLevel: [{ type: "entries", name: "At Higher Levels", entries: ["More dice."] }],
  },
};

const longsword = {
  name: "+1 Longsword",
  source: "DMG",
  edition: "classic",
  kind: "item",
  type: "M",
  rarity: "uncommon",
  requiresAttunement: false,
  json: { name: "+1 Longsword", source: "DMG", entries: ["A bonus to attack and damage."] },
};

const feature = (name: string, level: number) => ({
  name,
  source: "PHB",
  level,
  json: { name, source: "PHB", entries: [`${name} text.`] },
});

const barbarianAt3 = {
  level: 3,
  resources: [],
  spellSlots: [],
  optionalFeatures: [],
  features: [feature("Rage", 1), feature("Primal Path", 3)],
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("CatalogDetail", () => {
  it("renders a row's name, source and text through the token renderer", async () => {
    stubFetchByUrl({ "/api/spells/Fireball/PHB": fireball });
    renderAt("/spells/Fireball/PHB");

    await dialogNamed("Fireball");
    expect(screen.getByText("PHB")).toBeInTheDocument();
    expect(screen.getByText("Spell")).toBeInTheDocument();
    expect(screen.getByText("2014 rules")).toBeInTheDocument();
    expect(screen.getByTitle("This spell uses the 2014 rules")).toBeInTheDocument();
    expect(screen.getByText("bright").tagName).toBe("STRONG");
    expect(screen.getByRole("heading", { level: 3, name: "Blast" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 4, name: "Nested" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "At Higher Levels" })).toBeInTheDocument();
    expect(screen.getByText("More dice.")).toBeInTheDocument();
  });

  it("ends a spell on Add to…, and a class feature on nothing to add", async () => {
    stubFetchByUrl({
      "/api/spells/Fireball/PHB": fireball,
      "/api/classes/Barbarian/PHB/at/3": barbarianAt3,
    });
    renderAt("/spells/Fireball/PHB");
    await dialogNamed("Fireball");
    expect(screen.getByRole("button", { name: "Add to… Fireball (PHB)" })).toBeInTheDocument();

    cleanup();
    renderAt("/classes/Barbarian/PHB/features/Primal%20Path/PHB/3");
    await dialogNamed("Primal Path");
    expect(screen.queryByRole("button", { name: /^Add to…/ })).not.toBeInTheDocument();
  });

  it("reads a class feature from its class's grants at the level its address names", async () => {
    const fetchMock = stubFetchByUrl({ "/api/classes/Barbarian/PHB/at/3": barbarianAt3 });
    renderAt("/classes/Barbarian/PHB/features/Primal%20Path/PHB/3");

    await dialogNamed("Primal Path");
    expect(screen.getByText("Primal Path text.")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/classes/Barbarian/PHB/at/3", undefined);
  });

  it("says a feature granted at another level is not found at this one", async () => {
    stubFetchByUrl({ "/api/classes/Barbarian/PHB/at/3": barbarianAt3 });
    renderAt("/classes/Barbarian/PHB/features/Rage/PHB/3");

    await dialogNamed("Not found");
    expect(
      screen.getByText(/the class feature Rage \(PHB\) of Barbarian \(PHB\) at level 3/),
    ).toBeInTheDocument();
  });

  it("reads a subclass feature under the short name its tag carries", async () => {
    const berserker = {
      name: "Path of the Berserker",
      source: "PHB",
      shortName: "Berserker",
      className: "Barbarian",
      classSource: "PHB",
      edition: "classic",
      json: { name: "Path of the Berserker", source: "PHB" },
    };
    const list = (items: unknown[]) => ({ items, total: items.length, limit: 200, offset: 0 });
    const fetchMock = stubFetchByUrl({
      "/api/classes/Barbarian/PHB/subclasses?edition=classic&limit=200": list([berserker]),
      "/api/classes/Barbarian/PHB/subclasses?edition=one&limit=200": list([]),
      "/api/classes/Barbarian/PHB/subclasses/Path%20of%20the%20Berserker/PHB/at/3": {
        ...barbarianAt3,
        features: [feature("Frenzy", 3)],
      },
    });
    renderAt("/classes/Barbarian/PHB/subclasses/Berserker/PHB/features/Frenzy/PHB/3");

    await dialogNamed("Frenzy");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/classes/Barbarian/PHB/subclasses/Path%20of%20the%20Berserker/PHB/at/3",
      undefined,
    );
  });

  it("says a subclass short name the class does not have is not found", async () => {
    stubFetchByUrl({
      "/api/classes/Barbarian/PHB/subclasses?edition=classic&limit=200": { items: [] },
      "/api/classes/Barbarian/PHB/subclasses?edition=one&limit=200": { items: [] },
    });
    renderAt("/classes/Barbarian/PHB/subclasses/Nope/PHB/features/Frenzy/PHB/3");

    await dialogNamed("Not found");
    expect(
      screen.getByText(/the subclass feature Frenzy \(PHB\) of Nope \(PHB\)/),
    ).toBeInTheDocument();
  });

  it("reads a subrace under its race's pair", async () => {
    const fetchMock = stubFetchByUrl({
      "/api/races/Elf/PHB/subraces/High/PHB": {
        name: "High",
        source: "PHB",
        raceName: "Elf",
        raceSource: "PHB",
        edition: "classic",
        json: { name: "High", source: "PHB", entries: ["A keen mind."] },
      },
    });
    renderAt("/races/Elf/PHB/subraces/High/PHB");

    await screen.findByText("A keen mind.");
    expect(fetchMock).toHaveBeenCalledWith("/api/races/Elf/PHB/subraces/High/PHB", undefined);
  });

  it("says a feature level no class reaches is not found, without asking the API", async () => {
    const fetchMock = stubFetchByUrl({ "/api/characters": [] });
    renderAt("/classes/Barbarian/PHB/features/Rage/PHB/21");

    await dialogNamed("Not found");
    expect(fetchMock).not.toHaveBeenCalledWith(
      "/api/classes/Barbarian/PHB/features/Rage/PHB/21",
      undefined,
    );
  });

  it("says a row with no rules text of its own has none", async () => {
    stubFetchByUrl({
      "/api/classes/Barbarian/PHB": {
        name: "Barbarian",
        source: "PHB",
        edition: "classic",
        hitDie: 12,
        json: { name: "Barbarian", source: "PHB" },
      },
    });
    renderAt("/classes/Barbarian/PHB");

    await dialogNamed("Barbarian");
    expect(screen.getByText("This row carries no rules text of its own.")).toBeInTheDocument();
  });

  it("renders a class by its fields and a level table whose features open their own entries", async () => {
    stubFetchByUrl({
      "/api/classes/Barbarian/PHB": {
        name: "Barbarian",
        source: "PHB",
        edition: "classic",
        hitDie: 12,
        json: {
          name: "Barbarian",
          source: "PHB",
          hd: { number: 1, faces: 12 },
          classFeatures: ["Rage|Barbarian||1"],
        },
      },
      "/api/refs/resolve": {
        refs: [
          {
            name: "Rage",
            source: "PHB",
            entries: ["Rage text."],
            path: "/classes/Barbarian/PHB/features/Rage/PHB/1",
          },
        ],
      },
    });
    renderAt("/classes/Barbarian/PHB");

    await dialogNamed("Barbarian");
    expect(screen.getByText("d12")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Features" })).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Rage" })).toBeInTheDocument();
  });

  it("reads an optional feature through the catalog, labeled by its type", async () => {
    stubFetchByUrl({
      "/api/catalog/optfeature/Agonizing%20Blast/PHB": {
        type: "optfeature",
        name: "Agonizing Blast",
        source: "PHB",
        edition: "classic",
        json: { entries: ["Add your Charisma modifier."] },
      },
    });
    renderAt("/catalog/optfeature/Agonizing%20Blast/PHB");

    await screen.findByText("Add your Charisma modifier.");
    expect(screen.getByText("Optional feature")).toBeInTheDocument();
  });

  it("reads a deity under the pantheon its address carries", async () => {
    const fetchMock = stubFetchByUrl({
      "/api/catalog/deity/Moradin/PHB?qualifier=Dwarven": {
        type: "deity",
        name: "Moradin",
        source: "PHB",
        qualifier: "Dwarven",
        edition: null,
        json: { entries: ["The Soul Forger."] },
      },
    });
    renderAt("/catalog/deity/Moradin/PHB/Dwarven");

    await screen.findByText("The Soul Forger.");
    expect(screen.getByText("Dwarven")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/catalog/deity/Moradin/PHB?qualifier=Dwarven",
      undefined,
    );
  });

  it("renders a deity with no prose by its fields", async () => {
    stubFetchByUrl({
      "/api/catalog/deity/Moradin/PHB?qualifier=Nonhuman": {
        type: "deity",
        name: "Moradin",
        source: "PHB",
        qualifier: "Nonhuman",
        edition: null,
        json: {
          pantheon: "Nonhuman",
          alignment: ["L", "G"],
          domains: ["Forge", "Knowledge"],
          symbol: "Hammer and anvil",
        },
      },
    });
    renderAt("/catalog/deity/Moradin/PHB/Nonhuman");

    expect(await screen.findByText("Domains")).toBeInTheDocument();
    expect(screen.getByText("Forge, Knowledge")).toBeInTheDocument();
    expect(screen.getByText("Lawful good")).toBeInTheDocument();
    expect(screen.getByText("Hammer and anvil")).toBeInTheDocument();
    expect(screen.queryByText("Province")).not.toBeInTheDocument();
    expect(
      screen.queryByText("This row carries no rules text of its own."),
    ).not.toBeInTheDocument();
  });

  it("renders a language's fields ahead of its prose", async () => {
    stubFetchByUrl({
      "/api/catalog/language/Draconic/PHB": {
        type: "language",
        name: "Draconic",
        source: "PHB",
        edition: "classic",
        json: {
          type: "exotic",
          script: "Draconic",
          typicalSpeakers: ["Dragons"],
          entries: ["An old tongue."],
        },
      },
    });
    renderAt("/catalog/language/Draconic/PHB");

    expect(await screen.findByText("Exotic")).toBeInTheDocument();
    expect(screen.getByText("Typical Speakers")).toBeInTheDocument();
    expect(screen.getByText("Dragons")).toBeInTheDocument();
    expect(screen.getByText("An old tongue.")).toBeInTheDocument();
    expect(screen.getByText("Language")).toBeInTheDocument();
  });

  it("renders a table lookup as the table it is", async () => {
    stubFetchByUrl({
      "/api/catalog/table/Art%20Objects/DMG": {
        type: "table",
        name: "Art Objects",
        source: "DMG",
        edition: null,
        json: { name: "Art Objects", colLabels: ["d10", "Object"], rows: [["1", "Silver ewer"]] },
      },
    });
    renderAt("/catalog/table/Art%20Objects/DMG");

    expect(await screen.findByRole("cell", { name: "Silver ewer" })).toBeInTheDocument();
  });

  it("renders a monster as its stat block", async () => {
    stubFetchByUrl({
      "/api/catalog/monster/Goblin/MM": {
        type: "monster",
        name: "Goblin",
        source: "MM",
        edition: "classic",
        json: {
          size: ["S"],
          type: "humanoid",
          ac: [15],
          str: 8,
          dex: 14,
          con: 10,
          int: 10,
          wis: 8,
          cha: 8,
          action: [{ name: "Scimitar", entries: ["Slashes."] }],
          legendaryGroup: { name: "Goblin King", source: "MM" },
        },
      },
    });
    renderAt("/catalog/monster/Goblin/MM");

    expect(await screen.findByText("Small humanoid")).toBeInTheDocument();
    expect(screen.getByText("Armor Class")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "DEX" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "14 (+2)" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Actions" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 4, name: "Scimitar" })).toBeInTheDocument();
    expect(screen.getByText("Goblin King")).toBeInTheDocument();
    expect(screen.getByText("Monster")).toBeInTheDocument();
  });

  it("records a roll in a row opened from a spell's text as the row's, not the spell's", async () => {
    const fetchMock = stubFetchByUrl({
      "/api/catalog/monster/Wolf/MM": {
        type: "monster",
        name: "Wolf",
        source: "MM",
        edition: "classic",
        json: { action: [{ name: "Bite", entries: ["{@hit 4} to hit. {@damage 2d4+2} damage."] }] },
      },
    });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <RollingFor value="c1">
            <RollingSpell value="Fire Bolt">
              <CatalogDetail address="/catalog/monster/Wolf/MM" onClose={() => {}} />
            </RollingSpell>
          </RollingFor>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "Roll +4" }));
    fireEvent.click(screen.getByRole("button", { name: "Roll 2d4+2" }));
    await waitFor(() =>
      expect(
        fetchMock.mock.calls
          .filter(([url]) => String(url) === "/api/characters/c1/rolls")
          .map(([, init]) => JSON.parse(String(init?.body)).type),
      ).toEqual(["attack", "damage"]),
    );
  });

  it("records a roll in a row opened from a creature's stat block with no origin", async () => {
    const fetchMock = stubFetchByUrl({
      "/api/catalog/spell/Fire%20Bolt/PHB": {
        type: "spell",
        name: "Fire Bolt",
        source: "PHB",
        edition: "classic",
        json: { entries: ["The target takes {@damage 1d10} fire damage."] },
      },
    });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <RollingFor value="c1">
            <RollingCreature value="Wolf">
              <CatalogDetail address="/catalog/spell/Fire%20Bolt/PHB" onClose={() => {}} />
            </RollingCreature>
          </RollingFor>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "Roll 1d10" }));
    await waitFor(() =>
      expect(
        fetchMock.mock.calls
          .filter(([url]) => String(url) === "/api/characters/c1/rolls")
          .map(([, init]) => JSON.parse(String(init?.body))),
      ).toEqual([expect.not.objectContaining({ origin: expect.anything() })]),
    );
  });

  it("renders a legendary group as its lair actions and regional effects", async () => {
    stubFetchByUrl({
      "/api/catalog/legendaryGroup/Aboleth/MM": {
        type: "legendaryGroup",
        name: "Aboleth",
        source: "MM",
        edition: null,
        json: { lairActions: ["Lair."], regionalEffects: ["Region."] },
      },
    });
    renderAt("/catalog/legendaryGroup/Aboleth/MM");

    expect(await screen.findByRole("heading", { name: "Lair Actions" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Regional Effects" })).toBeInTheDocument();
    expect(screen.getByText("Legendary group")).toBeInTheDocument();
  });

  it("marks a homebrew row as homebrew", async () => {
    stubFetchByUrl({
      "/api/homebrew/spells/hb-1": {
        id: "hb-1",
        name: "Frost Nova",
        edition: "one",
        level: 2,
        school: "V",
        concentration: false,
        ritual: false,
        json: { ...fireball.json, name: "Frost Nova", source: "HB" },
        createdAt: "2026-01-01T00:00:00.000Z",
      },
    });
    renderAt("/homebrew/spells/hb-1");

    await dialogNamed("Frost Nova");
    expect(screen.getByText("Homebrew")).toBeInTheDocument();
  });

  it("lists a homebrew class's stored features in its level table and opens one", async () => {
    const features = [{ name: "Second Wind", level: 1, entries: ["Regain hit points."] }];
    stubFetchByUrl({
      "/api/homebrew/classes/hb-1": {
        id: "hb-1",
        name: "Warden",
        edition: "one",
        hitDie: 10,
        json: { name: "Warden", source: "HB", hd: { number: 1, faces: 10 } },
        createdAt: "2026-01-01T00:00:00.000Z",
        resources: [],
      },
      "/api/homebrew/classes/hb-1/features": features,
    });
    renderAt("/homebrew/classes/hb-1");

    await dialogNamed("Warden");
    expect(await screen.findByText("Second Wind")).toBeInTheDocument();
    cleanup();

    renderAt("/homebrew/classes/hb-1/features/1/Second%20Wind");
    await dialogNamed("Second Wind");
    expect(await screen.findByText("Regain hit points.")).toBeInTheDocument();
  });

  it("leaves a feature whose name would break its tag out of the level table, and survives a failed features request", async () => {
    const warden = {
      id: "hb-1",
      name: "Warden",
      edition: "one",
      hitDie: 10,
      json: { name: "Warden", source: "HB", hd: { number: 1, faces: 10 } },
      createdAt: "2026-01-01T00:00:00.000Z",
      resources: [],
    };
    stubFetchByUrl({
      "/api/homebrew/classes/hb-1": warden,
      "/api/homebrew/classes/hb-1/features": [
        { name: "Bad|Name", level: 1, entries: ["x"] },
        { name: "Good", level: 1, entries: ["y"] },
      ],
    });
    renderAt("/homebrew/classes/hb-1");
    await dialogNamed("Warden");
    expect(await screen.findByText("Good")).toBeInTheDocument();
    expect(screen.queryByText("Bad|Name")).not.toBeInTheDocument();
    cleanup();

    stubFetchByUrl({ "/api/homebrew/classes/hb-1": warden });
    renderAt("/homebrew/classes/hb-1");
    await dialogNamed("Warden");
  });

  it("renders a magic variant under the name its expansion gives it", async () => {
    stubFetchByUrl({ "/api/items/Longsword/PHB/variants/%2B1%20Weapon/DMG": longsword });
    renderAt("/items/Longsword/PHB/variants/%2B1%20Weapon/DMG");

    await dialogNamed("+1 Longsword");
  });

  it("leaves upstream's star off a name it still reads the row by, and marks an item group unaddable", async () => {
    const potions = {
      ...longsword,
      name: "Potion of Healing (*)",
      kind: "itemGroup",
      type: "P",
      rarity: "varies",
      json: { name: "Potion of Healing (*)", source: "DMG", entries: ["A family of potions."] },
    };
    const fetchMock = stubFetchByUrl({
      "/api/items/Potion%20of%20Healing%20(*)/DMG": potions,
    });
    renderAt("/items/Potion%20of%20Healing%20(*)/DMG");

    await dialogNamed("Potion of Healing");
    expect(screen.getByText("Item group")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Add to…/ })).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/items/Potion%20of%20Healing%20(*)/DMG", undefined);
  });

  it("names a starred row it cannot find without the star", async () => {
    stubFetchByUrl({});
    renderAt("/items/Arrow%20of%20Slaying%20(*)/DMG");

    await dialogNamed("Not found");
    expect(
      screen.getByText("Nothing answers to the item Arrow of Slaying (DMG)."),
    ).toBeInTheDocument();
  });

  it("links what an Artificer replicates an item with, and leaves one the catalog lacks as text", async () => {
    const replicable = {
      ...longsword,
      json: {
        ...longsword.json,
        classFeatures: ["replicate magic item|artificer|efa|2|efa"],
        optionalfeatures: ["replicate magic item|tce"],
      },
    };
    const feature = {
      name: "Replicate Magic Item",
      source: "EFA",
      entries: ["Make an item."],
      path: "/classes/Artificer/EFA/features/Replicate%20Magic%20Item/EFA/2",
    };
    stubFetchByUrl({
      "/api/items/%2B1%20Longsword/DMG": replicable,
      "/api/refs/resolve": { refs: [feature, null] },
    });
    renderAt("/items/%2B1%20Longsword/DMG");

    await dialogNamed("+1 Longsword");
    await screen.findByRole("button", { name: "Replicate Magic Item" });
    const [linked, plain] = screen.getAllByText("Replicate Magic Item");
    expect(linked?.closest("button")).not.toBeNull();
    expect(plain?.closest("button")).toBeNull();
    expect(plain?.closest("p")).toHaveTextContent(
      "An Artificer can replicate this item with Replicate Magic Item or the Replicate Magic Item infusion.",
    );
  });

  describe("JSON view", () => {
    const toggle = () => screen.getByRole("button", { name: "JSON" });

    it("starts closed, then shows exactly the row's JSON, read-only, in a region", async () => {
      stubFetchByUrl({ "/api/items/%2B1%20Longsword/DMG": longsword });
      renderAt("/items/%2B1%20Longsword/DMG");
      await dialogNamed("+1 Longsword");

      expect(toggle()).toHaveAttribute("aria-expanded", "false");
      expect(screen.queryByRole("region", { name: "Row JSON" })).not.toBeInTheDocument();

      fireEvent.click(toggle());
      expect(toggle()).toHaveAttribute("aria-expanded", "true");
      const region = screen.getByRole("region", { name: "Row JSON" });
      expect(region.textContent).toBe(JSON.stringify(longsword.json, null, 2));
      expect(region.textContent).not.toContain("rarity");
      expect(region.querySelector("input, textarea, [contenteditable]")).toBeNull();
    });

    it.each([
      [
        "a catalog spell",
        "/spells/Fireball/PHB",
        { "/api/spells/Fireball/PHB": fireball },
        fireball,
      ],
      [
        "a homebrew spell",
        "/homebrew/spells/hb-1",
        {
          "/api/homebrew/spells/hb-1": {
            id: "hb-1",
            name: "Frost Nova",
            edition: "one",
            level: 2,
            school: "V",
            concentration: false,
            ritual: false,
            json: { ...fireball.json, name: "Frost Nova", source: "HB" },
            createdAt: "2026-01-01T00:00:00.000Z",
          },
        },
        { json: { ...fireball.json, name: "Frost Nova", source: "HB" } },
      ],
      [
        "a catalog monster",
        "/catalog/monster/Goblin/MM",
        {
          "/api/catalog/monster/Goblin/MM": {
            type: "monster",
            name: "Goblin",
            source: "MM",
            edition: "classic",
            json: { size: ["S"], type: "humanoid" },
          },
        },
        { json: { size: ["S"], type: "humanoid" } },
      ],
    ])("offers it for %s", async (_kind, address, routes, expected) => {
      stubFetchByUrl(routes);
      renderAt(address);
      await screen.findByRole("dialog");
      await screen.findByRole("button", { name: "JSON" });

      fireEvent.click(toggle());
      expect(
        JSON.parse(screen.getByRole("region", { name: "Row JSON" }).textContent ?? ""),
      ).toEqual(expected.json);
    });

    it("copies the JSON and says so", async () => {
      const writeText = vi.fn(async () => {});
      vi.stubGlobal("navigator", { clipboard: { writeText } });
      stubFetchByUrl({ "/api/items/%2B1%20Longsword/DMG": longsword });
      renderAt("/items/%2B1%20Longsword/DMG");
      await dialogNamed("+1 Longsword");

      fireEvent.click(toggle());
      fireEvent.click(screen.getByRole("button", { name: "Copy JSON" }));
      expect(writeText).toHaveBeenCalledWith(JSON.stringify(longsword.json, null, 2));
      expect(await screen.findByText("Copied")).toBeInTheDocument();
    });
  });

  it("says an address no target matches is not found, without asking the API", async () => {
    const fetchMock = stubFetchByUrl({});
    renderAt("/monsters/Goblin/MM");

    await dialogNamed("Not found");
    expect(screen.getByText(/Nothing answers to \/monsters\/Goblin\/MM\./)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ["the close button", () => fireEvent.click(screen.getByRole("button", { name: "Close" }))],
    [
      "the backdrop",
      () => {
        fireEvent.pointerDown(screen.getByRole("dialog"));
        fireEvent.click(screen.getByRole("dialog"));
      },
    ],
    ["Escape", () => fireEvent(screen.getByRole("dialog"), new Event("cancel"))],
  ])("closes by %s", async (_how, close) => {
    stubFetchByUrl({ "/api/spells/Fireball/PHB": fireball });
    const onClose = renderAt("/spells/Fireball/PHB");
    await dialogNamed("Fireball");

    close();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("stays open for a click inside its content", async () => {
    stubFetchByUrl({ "/api/spells/Fireball/PHB": fireball });
    const onClose = renderAt("/spells/Fireball/PHB");
    await dialogNamed("Fireball");

    fireEvent.click(screen.getByText("More dice."));
    expect(onClose).not.toHaveBeenCalled();
  });

  it("stays open for a selection dragged from its content onto the backdrop", async () => {
    stubFetchByUrl({ "/api/spells/Fireball/PHB": fireball });
    const onClose = renderAt("/spells/Fireball/PHB");
    await dialogNamed("Fireball");

    fireEvent.pointerDown(screen.getByText("More dice."));
    fireEvent.click(screen.getByRole("dialog"));
    expect(onClose).not.toHaveBeenCalled();
  });

  it("says what a stale link looked for", async () => {
    stubFetchByUrl({});
    renderAt("/spells/Fireball/XPHB");

    await dialogNamed("Not found");
    expect(
      screen.getByText(/Nothing answers to the spell Fireball \(XPHB\)\./),
    ).toBeInTheDocument();
  });

  it("shows a refusal that is not a 404 as an error", async () => {
    const url = "/api/items/Club/PHB/variants/Vorpal%20Sword/DMG";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ error: "Not a sword" }), { status: 409 })),
    );
    renderAt(url.replace("/api", ""));

    expect(await screen.findByRole("alert")).toHaveTextContent("Not a sword");
  });
});
