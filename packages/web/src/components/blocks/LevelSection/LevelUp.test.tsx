import type { CharacterDefinition, CharacterRecord } from "@dnd/character";
import { QueryClient, QueryClientProvider, skipToken, useQuery } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from "vitest";
import { characterKey } from "../../../hooks/characterKeys.ts";
import { characterRecord, derivedRecord } from "../../../test/records.ts";
import { LevelHistory } from "./LevelHistory.tsx";
import { LevelUp } from "./LevelUp.tsx";

vi.mock("@dnd/dice", () => ({ rollDice: () => ({ total: 5 }) }));

const WARLOCK = { name: "Warlock", source: "XPHB" };
const XPHB = (name: string) => ({ name, source: "XPHB" });
const feature = (name: string, level: number, extra: object = {}) => ({
  ...XPHB(name),
  level,
  json: XPHB(name),
  ...extra,
});
const grants = (level: number, invocations: number, features: object[]) => ({
  level,
  resources: [],
  spellSlots: [],
  optionalFeatures: invocations > 0 ? [{ featureType: "EI", known: invocations }] : [],
  features,
});
const page = (items: object[]) => ({ items, total: items.length });

/** A class's table at `level`: its resources and the slots it holds at each spell level. */
const casterGrants = (level: number, resources: Record<string, string>, slots: number[]) => ({
  level,
  resources: Object.entries(resources).map(([resourceKey, value]) => ({ resourceKey, value })),
  spellSlots: slots.map((count, index) => ({ slotLevel: index + 1, slots: count })),
  optionalFeatures: [],
  features: [],
});

const FIGHTER = { name: "Fighter", source: "XPHB" };
const SORCERER = { name: "Sorcerer", source: "PHB" };
const CLERIC = XPHB("Cleric");
const KNIGHT_FIGHTER = { name: "Fighter", source: "PHB" };
const fighterSubclass = (name: string, shortName: string, json: object = {}) => ({
  name,
  source: "PHB",
  shortName,
  className: "Fighter",
  classSource: "PHB",
  edition: "classic",
  json: { name, source: "PHB", shortName, ...json },
});

/** Each spell's level and the classes whose list holds it. */
const SPELLS: Record<string, { level: number; lists: string[] }> = {
  "Fire Bolt": { level: 0, lists: ["Sorcerer"] },
  Prestidigitation: { level: 0, lists: ["Wizard"] },
  Shield: { level: 1, lists: ["Sorcerer"] },
  "Misty Step": { level: 2, lists: ["Sorcerer"] },
  Fireball: { level: 3, lists: ["Sorcerer", "Wizard"] },
  "Magic Missile": { level: 1, lists: ["Wizard"] },
  "Burning Hands": { level: 1, lists: ["Sorcerer"] },
  Light: { level: 0, lists: ["Sorcerer"] },
  "Mage Armor": { level: 1, lists: ["Wizard"] },
};
const WIZARD = { name: "Wizard", source: "PHB" };
const ROGUE = XPHB("Rogue");
const PALADIN = XPHB("Paladin");
const BARD = XPHB("Bard");
const BARBARIAN = { name: "Barbarian", source: "PHB" };

/** A class row a character multiclasses into, with what its `multiclassing` grants. */
const entryRow = (ref: { name: string; source: string }, hitDie: number, json: object) => ({
  ...ref,
  edition: "one",
  hitDie,
  json: { ...ref, ...json },
});

const OPTFEATURES = ["Feint", "Parry", "Rally", "Riposte"].map((name) => ({
  type: "optfeature",
  name,
  source: "PHB",
  edition: "classic",
  optionalFeature: { prerequisites: [] },
}));
const SEARCH: Record<string, object[]> = {
  class: [ROGUE, PALADIN, BARD, WARLOCK].map((ref) => ({ type: "class", ...ref, edition: "one" })),
  item: ["Lute", "Flute"].map((name) => ({
    type: "item",
    ...XPHB(name),
    edition: "one",
    item: { kinds: ["tool"], rarity: null, category: null, tool: "instrument" },
  })),
  optfeature: OPTFEATURES,
  "skill,language": ["Acrobatics", "Stealth"].map((name) => ({
    type: "skill",
    ...XPHB(name),
    edition: "one",
  })),
};

/** A homebrew subclass of the catalog Warlock, which the subclass list carries beside the catalog's. */
const HEXBLADE = {
  id: "hb_hexblade",
  name: "Hexblade Patron",
  edition: "one",
  className: "Warlock",
  classSource: "XPHB",
  json: {
    name: "Hexblade Patron",
    source: "HB",
    shortName: "Hexblade Patron",
    className: "Warlock",
    classSource: "XPHB",
  },
  createdAt: "2026-01-01T00:00:00.000Z",
};

/** A homebrew class that gains its subclass at 3rd level, and a homebrew subclass of it. */
const WARDEN = {
  id: "hb_warden",
  name: "Warden",
  edition: "one",
  hitDie: 10,
  json: { name: "Warden", source: "HB", hd: { number: 1, faces: 10 }, subclassLevel: 3 },
  createdAt: "2026-01-01T00:00:00.000Z",
};

const OATH_OF_ROOTS = {
  id: "hb_roots",
  name: "Oath of Roots",
  edition: "one",
  className: "Warden",
  classSource: "HB",
  classId: WARDEN.id,
  json: { name: "Oath of Roots", source: "HB", shortName: "Oath of Roots" },
  createdAt: "2026-01-01T00:00:00.000Z",
};

const maneuvers = (progression: Record<string, number>) => [{ featureType: ["MV:B"], progression }];

/** A homebrew class with no subclass that knows a maneuver from 2nd level and two from 5th. */
const MARSHAL = {
  id: "hb_marshal",
  name: "Marshal",
  edition: "one",
  hitDie: 10,
  json: {
    name: "Marshal",
    source: "HB",
    hd: { number: 1, faces: 10 },
    optionalfeatureProgression: maneuvers({ "2": 1, "5": 2 }),
  },
  createdAt: "2026-01-01T00:00:00.000Z",
};

/** A homebrew subclass of the catalog Warlock that knows two maneuvers from 3rd level and three from 4th. */
const BLADEWARD = {
  ...HEXBLADE,
  id: "hb_bladeward",
  name: "Bladeward Patron",
  json: {
    ...HEXBLADE.json,
    name: "Bladeward Patron",
    shortName: "Bladeward",
    optionalfeatureProgression: maneuvers({ "3": 2, "4": 3 }),
  },
};

const ROWS: Record<string, unknown> = {
  "/api/homebrew/classes/hb_warden": { ...WARDEN, resources: [] },
  "/api/homebrew/classes/hb_marshal": { ...MARSHAL, resources: [] },
  "/api/classes/Marshal/HB/subclasses?edition=one&limit=200": page([]),
  "/api/classes/Warden/HB/subclasses?edition=one&limit=200": page([OATH_OF_ROOTS]),
  "/api/homebrew/races": [],
  "/api/homebrew/classes": [],
  "/api/homebrew/backgrounds": [],
  "/api/homebrew/feats": [],
  "/api/backgrounds?edition=one&limit=200": page([
    {
      ...XPHB("Charlatan"),
      edition: "one",
      json: { ...XPHB("Charlatan"), armorProficiencies: [{ medium: true }] },
    },
  ]),
  "/api/races/Half-Elf/XPHB": {
    ...XPHB("Half-Elf"),
    edition: "one",
    json: { ...XPHB("Half-Elf"), weaponProficiencies: [{ simple: true }] },
  },
  "/api/classes/Fighter/XPHB": { ...FIGHTER, edition: "one", hitDie: 10, json: FIGHTER },
  "/api/classes/Fighter/XPHB/subclasses?edition=one&limit=200": page([]),
  "/api/classes/Fighter/XPHB/at/1": grants(1, 0, [feature("Second Wind", 1)]),
  "/api/classes/Fighter/XPHB/at/2": grants(2, 0, [feature("Action Surge", 2)]),
  "/api/classes/Warlock/XPHB": {
    ...WARLOCK,
    edition: "one",
    hitDie: 8,
    json: {
      ...WARLOCK,
      proficiency: ["wis", "cha"],
      startingProficiencies: {
        skills: [{ choose: { from: ["acrobatics"], count: 1 } }],
        armorProficiencies: [{ light: true, medium: true }],
        weapons: ["simple", "martial"],
      },
      classFeatures: [
        { classFeature: "Warlock Subclass|Warlock|XPHB|3", gainSubclassFeature: true },
      ],
    },
  },
  "/api/classes/Warlock/XPHB/subclasses?edition=one&limit=200": page([
    {
      name: "Fiend Patron",
      source: "XPHB",
      shortName: "Fiend",
      className: "Warlock",
      classSource: "XPHB",
      edition: "one",
      json: { name: "Fiend Patron", source: "XPHB", shortName: "Fiend" },
    },
    {
      name: "Archfey Patron",
      source: "XPHB",
      shortName: "Archfey",
      className: "Warlock",
      classSource: "XPHB",
      edition: "one",
      json: { name: "Archfey Patron", source: "XPHB", shortName: "Archfey" },
    },
    HEXBLADE,
    BLADEWARD,
  ]),
  // Three from the first level, where the 2024 table has one, so leveling to 2 asks for none.
  "/api/classes/Warlock/XPHB/at/1": grants(1, 3, [feature("Pact Magic", 1)]),
  "/api/classes/Warlock/XPHB/at/2": grants(2, 3, [feature("Magical Cunning", 2)]),
  "/api/classes/Warlock/XPHB/at/3": grants(3, 3, [feature("Warlock Subclass", 3)]),
  "/api/classes/Warlock/XPHB/at/4": grants(4, 3, [
    feature("Ability Score Improvement", 4),
    feature("Pact Choice", 4, { choose: 1 }),
    feature("Pact of the Blade", 4, { offeredBy: XPHB("Pact Choice") }),
    feature("Pact of the Tome", 4, { offeredBy: XPHB("Pact Choice") }),
  ]),
  "/api/classes/Warlock/XPHB/at/5": grants(5, 4, []),
  "/api/classes/Warlock/XPHB/subclasses/Fiend%20Patron/XPHB/at/3": grants(3, 0, [
    feature("Dark One's Blessing", 3),
  ]),
  "/api/classes/Warlock/XPHB/subclasses/Fiend%20Patron/XPHB/at/4": grants(4, 0, [
    feature("Dark One's Blessing", 3),
    feature("Fiend Gift", 3, { choose: 1 }),
    feature("Hellfire", 3, { offeredBy: XPHB("Fiend Gift") }),
  ]),
  "/api/classes/Warlock/XPHB/subclasses/Fiend%20Patron/XPHB/at/5": grants(5, 0, []),
  ...Object.fromEntries(
    [3, 4].map((level) => [
      `/api/classes/Warlock/XPHB/subclasses/Archfey%20Patron/XPHB/at/${level}`,
      grants(level, 0, [
        feature("Fey Gift", 3, { choose: 1 }),
        feature("Misty Escape", 3, { offeredBy: XPHB("Fey Gift") }),
        feature("Beguiling Defenses", 3, { offeredBy: XPHB("Fey Gift") }),
      ]),
    ]),
  ),
  "/api/classes/Rogue/XPHB": entryRow(ROGUE, 8, {
    primaryAbility: [{ dex: true }],
    proficiency: ["dex", "int"],
    startingProficiencies: {
      armorProficiencies: [{ light: true }],
      toolProficiencies: [{ "thieves' tools": true }],
    },
    multiclassing: {
      proficienciesGained: {
        skills: [{ choose: { from: ["acrobatics", "stealth"], count: 1 } }],
        toolProficiencies: [{ "thieves' tools": true }],
        armorProficiencies: [{ light: true }],
      },
    },
  }),
  "/api/classes/Rogue/XPHB/subclasses?edition=one&limit=200": page([]),
  "/api/classes/Rogue/XPHB/at/1": grants(1, 0, [feature("Sneak Attack", 1)]),
  "/api/classes/Paladin/XPHB": entryRow(PALADIN, 10, {
    primaryAbility: [{ str: true, cha: true }],
    multiclassing: {
      proficienciesGained: {
        weapons: ["martial"],
        armorProficiencies: [{ light: true, medium: true, shield: true }],
      },
    },
  }),
  "/api/classes/Paladin/XPHB/subclasses?edition=one&limit=200": page([]),
  "/api/classes/Bard/XPHB": entryRow(BARD, 8, {
    primaryAbility: [{ cha: true }],
    startingProficiencies: {
      skills: [{ choose: { from: ["acrobatics", "stealth"], count: 1 } }],
      toolProficiencies: [{ anyMusicalInstrument: 1 }],
    },
    multiclassing: {
      proficienciesGained: {
        skills: [{ choose: { from: ["acrobatics", "stealth"], count: 1 } }],
        toolProficiencies: [{ anyMusicalInstrument: 1 }],
        armorProficiencies: [{ light: true }],
      },
    },
  }),
  "/api/classes/Bard/XPHB/subclasses?edition=one&limit=200": page([]),
  "/api/classes/Bard/XPHB/at/1": grants(1, 0, [feature("Bardic Inspiration", 1)]),
  "/api/classes/Paladin/XPHB/at/1": grants(1, 0, [feature("Lay On Hands", 1)]),
  "/api/classes/Barbarian/PHB": { ...BARBARIAN, edition: "classic", hitDie: 12, json: BARBARIAN },
  "/api/classes/Barbarian/PHB/subclasses?edition=classic&limit=200": page([]),
  "/api/classes/Barbarian/PHB/at/10": {
    ...casterGrants(10, {}, []),
    features: [
      {
        name: "Primal Knowledge",
        source: "TCE",
        level: 3,
        json: { name: "Primal Knowledge", source: "TCE" },
      },
    ],
  },
  "/api/classes/Sorcerer/PHB": { ...SORCERER, edition: "classic", hitDie: 6, json: SORCERER },
  "/api/classes/Sorcerer/PHB/subclasses?edition=classic&limit=200": page([]),
  "/api/classes/Sorcerer/PHB/at/3": casterGrants(
    3,
    { cantrips_known: "4", spells_known: "4" },
    [4, 2],
  ),
  "/api/classes/Sorcerer/PHB/at/4": casterGrants(
    4,
    { cantrips_known: "5", spells_known: "5" },
    [4, 3],
  ),
  "/api/classes/Sorcerer/PHB/at/5": casterGrants(
    5,
    { cantrips_known: "5", spells_known: "6" },
    [4, 3, 2],
  ),
  "/api/classes/Fighter/PHB": {
    ...KNIGHT_FIGHTER,
    edition: "classic",
    hitDie: 10,
    json: {
      ...KNIGHT_FIGHTER,
      multiclassing: { requirements: { str: 13 } },
      classFeatures: [
        { classFeature: "Martial Archetype|Fighter|PHB|3", gainSubclassFeature: true },
      ],
    },
  },
  "/api/classes/Fighter/PHB/subclasses?edition=classic&limit=200": page([
    fighterSubclass("Eldritch Knight", "Eldritch Knight"),
    fighterSubclass("Champion", "Champion"),
    { ...fighterSubclass("Cavalier", "Cavalier"), source: "XGE" },
    fighterSubclass("Battle Master", "Battle Master"),
    fighterSubclass("Lorekeeper", "Lorekeeper", {
      additionalSpells: [
        {
          known: { "3": [{ choose: "level=0|class=Wizard" }, { choose: "level=0|class=Wizard" }] },
        },
      ],
    }),
    fighterSubclass("Loresinger", "Loresinger", {
      additionalSpells: [
        {
          known: {
            "3": [
              { choose: "level=0;1;2;3|class=Wizard" },
              { choose: "level=0;1;2;3|class=Wizard" },
            ],
          },
        },
      ],
    }),
    fighterSubclass("Halfsinger", "Halfsinger", {
      additionalSpells: [
        {
          known: {
            "3": [{ choose: "level=0;1;2|class=Wizard" }, { choose: "level=1;2|class=Wizard" }],
          },
        },
      ],
    }),
    fighterSubclass("Threesinger", "Threesinger", {
      additionalSpells: [
        {
          known: {
            "3": [
              { choose: "level=0|class=Wizard" },
              { choose: "level=0;1;2|class=Wizard" },
              { choose: "level=1;2|class=Wizard" },
            ],
          },
        },
      ],
    }),
  ]),
  "/api/classes/Fighter/PHB/at/2": casterGrants(2, {}, []),
  "/api/classes/Fighter/PHB/at/3": casterGrants(3, {}, []),
  "/api/classes/Fighter/PHB/subclasses/Eldritch%20Knight/PHB/at/3": casterGrants(
    3,
    { cantrips_known: "2", spells_known: "3" },
    [2],
  ),
  "/api/classes/Fighter/PHB/subclasses/Champion/PHB/at/3": casterGrants(3, {}, []),
  "/api/classes/Fighter/PHB/subclasses/Cavalier/XGE/at/3": {
    ...casterGrants(3, {}, []),
    features: [
      {
        name: "Bonus Proficiency",
        source: "XGE",
        level: 3,
        json: { name: "Bonus Proficiency", source: "XGE" },
      },
    ],
  },
  "/api/classes/Fighter/PHB/subclasses/Lorekeeper/PHB/at/3": casterGrants(3, {}, []),
  "/api/classes/Fighter/PHB/subclasses/Lorekeeper/PHB/at/4": casterGrants(4, {}, []),
  "/api/classes/Fighter/PHB/subclasses/Loresinger/PHB/at/3": casterGrants(3, {}, []),
  "/api/classes/Fighter/PHB/subclasses/Halfsinger/PHB/at/3": casterGrants(3, {}, []),
  "/api/classes/Fighter/PHB/subclasses/Threesinger/PHB/at/3": casterGrants(3, {}, []),
  "/api/classes/Fighter/PHB/at/4": casterGrants(4, {}, []),
  "/api/classes/Fighter/PHB/subclasses/Battle%20Master/PHB/at/3": {
    ...casterGrants(3, {}, []),
    optionalFeatures: [{ featureType: "MV:B", known: 3 }],
  },
  "/api/classes/Cleric/XPHB": { ...CLERIC, edition: "one", hitDie: 8, json: CLERIC },
  "/api/classes/Cleric/XPHB/subclasses?edition=one&limit=200": page([]),
  "/api/classes/Cleric/XPHB/at/1": casterGrants(
    1,
    { cantrips_known: "3", prepared_spells: "4" },
    [2],
  ),
  "/api/classes/Cleric/XPHB/at/2": casterGrants(
    2,
    { cantrips_known: "3", prepared_spells: "5" },
    [3],
  ),
  "/api/classes/Wizard/PHB": { ...WIZARD, edition: "classic", hitDie: 6, json: WIZARD },
  "/api/classes/Wizard/PHB/subclasses?edition=classic&limit=200": page([]),
  "/api/classes/Wizard/PHB/at/3": casterGrants(3, { cantrips_known: "3" }, [4, 2]),
  "/api/classes/Wizard/PHB/at/4": casterGrants(4, { cantrips_known: "3" }, [4, 3]),
  "/api/classes/Wizard/XPHB": {
    ...XPHB("Wizard"),
    edition: "one",
    hitDie: 6,
    json: XPHB("Wizard"),
  },
  "/api/classes/Wizard/XPHB/subclasses?edition=one&limit=200": page([]),
  "/api/classes/Wizard/XPHB/at/3": casterGrants(
    3,
    { cantrips_known: "3", prepared_spells: "6" },
    [4, 2],
  ),
  "/api/classes/Wizard/XPHB/at/4": casterGrants(
    4,
    { cantrips_known: "3", prepared_spells: "7" },
    [4, 3],
  ),
  "/api/feats?edition=classic&limit=200": page([]),
  "/api/feats?edition=one&limit=200": page([
    { ...XPHB("Alert"), edition: "one", json: { ...XPHB("Alert"), category: "G" } },
  ]),
};

/** Vex as a milestone Warlock of `count` levels, with an Armor Class override standing. */
function warlock(count: number, edit: Partial<CharacterDefinition> = {}): CharacterRecord {
  const record = characterRecord("1", "Vex");
  return {
    ...record,
    level: count,
    definition: {
      ...record.definition,
      levels: Array.from({ length: count }, () => ({ class: WARLOCK })),
      leveling: "milestone",
      overrides: { armorClass: 17 },
      ...edit,
    },
  };
}

/** Vex as a 2014 Sorcerer of `count` levels, who knows Shield. */
function sorcerer(count: number): CharacterRecord {
  const base = warlock(count);
  return {
    ...base,
    edition: "classic",
    definition: {
      ...base.definition,
      edition: "classic",
      levels: Array.from({ length: count }, () => ({ class: SORCERER })),
      spells: [{ ref: { name: "Shield", source: "PHB" }, prepared: false }],
    },
  };
}

function Seeded({ id, history }: { id: string; history: boolean }) {
  const { data } = useQuery<CharacterRecord>({ queryKey: characterKey(id), queryFn: skipToken });
  if (!data) return null;
  return (
    <>
      <LevelUp character={data} />
      {history && <LevelHistory character={data} />}
    </>
  );
}

let writes: Mock;
let server: CharacterRecord;
let readable: boolean;
let searchable: boolean;
let spellSearches: URLSearchParams[];

/** Stands for a write from another tab, which this tab's cache has not seen. */
function editElsewhere(edit: Partial<CharacterDefinition>) {
  server = {
    ...server,
    definition: { ...server.definition, ...edit },
    updatedAt: "2024-01-01T00:05:00.000Z",
  };
}

/** Each spell's name and level, and whether the list the request names holds it. */
function lookupResponse(init: RequestInit) {
  const request = JSON.parse(String(init.body)) as {
    spells: { name: string }[];
    list?: { class: { name: string } };
  };
  const spells = request.spells.map(({ name }) => {
    const spell = SPELLS[name];
    if (!spell) return null;
    const listed = request.list && spell.lists.includes(request.list.class.name);
    return { name, level: spell.level, ...(request.list && { listed }) };
  });
  return new Response(JSON.stringify({ spells }));
}

/** A search answers every type but a class with a client error, which nothing retries, while `searchable` is off. */
function searchResponse(path: string) {
  const params = new URL(path, "http://local").searchParams;
  const type = params.get("type") ?? "";
  if (!searchable && type !== "class")
    return new Response(JSON.stringify({ error: "refused" }), { status: 400 });
  if (type === "spell") spellSearches.push(params);
  const items =
    type === "spell"
      ? Object.entries(SPELLS)
          .filter(([, { level }]) => level >= Number(params.get("minLevel")))
          .filter(([, { level }]) => level <= Number(params.get("maxLevel")))
          .map(([name]) => ({ type: "spell", name, source: "PHB", edition: "classic" }))
      : (SEARCH[type] ?? []);
  return new Response(JSON.stringify({ ...page(items), limit: 200, offset: 0 }));
}

function renderSeeded(character: CharacterRecord, { history = false } = {}) {
  server = character;
  readable = true;
  searchable = true;
  spellSearches = [];
  writes = vi.fn(async (_url: string, init: RequestInit) => {
    const since = new Headers(init.headers).get("If-Unmodified-Since");
    if (since !== null && Date.parse(server.updatedAt) > Date.parse(since))
      return new Response(JSON.stringify({ error: "The character changed" }), { status: 412 });
    server = { ...server, definition: JSON.parse(String(init.body)) };
    return new Response(JSON.stringify(server));
  });
  vi.stubGlobal("fetch", async (url: RequestInfo | URL, init?: RequestInit) => {
    const path = String(url);
    if (path === "/api/characters/1/derived")
      return new Response(JSON.stringify(derivedRecord(server.definition)));
    if (init?.method === "PUT") return writes(path, init);
    if (init?.method === "POST") return lookupResponse(init);
    if (path === "/api/characters/1")
      return readable
        ? new Response(JSON.stringify(server))
        : new Response(JSON.stringify({ error: "offline" }), { status: 500 });
    if (path in ROWS) return new Response(JSON.stringify(ROWS[path]));
    if (path.startsWith("/api/search?")) return searchResponse(path);
    return new Response(JSON.stringify({ error: `unstubbed ${path}` }), { status: 404 });
  });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  client.setQueryData(characterKey(character.id), character);
  render(
    <QueryClientProvider client={client}>
      <Seeded id={character.id} history={history} />
    </QueryClientProvider>,
  );
  return client;
}

const sent = (): CharacterDefinition => JSON.parse(String(writes.mock.calls.at(-1)?.[1]?.body));
/** The open dialog by tag: `getByRole("dialog")` walks the whole page's accessibility tree on every query scoped to it. */
const dialog = () => {
  const open = document.querySelector<HTMLElement>("dialog[open]");
  if (!open) throw new Error("no dialog is open");
  return open;
};
const applyButton = () => within(dialog()).getByRole("button", { name: "Apply level up" });

async function open() {
  fireEvent.click(screen.getByRole("button", { name: "Level up" }));
  await within(dialog()).findByText(/Choose how this level's hit points are found/);
}

async function multiclassInto(name: string) {
  fireEvent.click(within(dialog()).getByRole("combobox", { name: "Class" }));
  fireEvent.click(await within(dialog()).findByRole("option", { name: `${name} (new) → 1` }));
}

async function pickSpell(label: string, option: string) {
  fireEvent.focus(within(dialog()).getByRole("combobox", { name: label }));
  fireEvent.click(await within(dialog()).findByRole("option", { name: new RegExp(option) }));
}

function choose(name: string, option: string) {
  fireEvent.click(within(dialog()).getByRole("combobox", { name }));
  fireEvent.click(within(dialog()).getByRole("option", { name: option }));
}

beforeEach(() => localStorage.clear());

afterEach(() => {
  vi.unstubAllGlobals();
  ROWS["/api/homebrew/races"] = [];
  ROWS["/api/homebrew/classes"] = [];
});

describe("LevelUp", () => {
  it("writes the level at the average as its own undo entry, keeps an override, and lists what moved", async () => {
    renderSeeded(warlock(1));
    await open();
    expect(applyButton()).toHaveAttribute("aria-disabled", "true");
    expect(within(dialog()).getByText(/Magical Cunning/)).toBeVisible();

    fireEvent.click(within(dialog()).getByRole("button", { name: "Average (5)" }));
    expect(within(dialog()).getByText("Average 5 +2 Constitution = +7 hit points")).toBeVisible();
    fireEvent.click(applyButton());

    await waitFor(() => expect(writes).toHaveBeenCalledTimes(1));
    await within(dialog()).findByText("Hit point maximum");
    expect(writes).toHaveBeenCalledTimes(1);
    expect(new Headers(writes.mock.calls[0]?.[1]?.headers).get("Undo-Entry")).toBe("own");
    expect(sent().levels).toEqual([{ class: WARLOCK }, { class: WARLOCK }]);
    expect(sent().overrides).toEqual({ armorClass: 17 });
    expect(within(dialog()).getByText("10 → 17")).toBeVisible();
    expect(within(dialog()).getByText("New features:").parentElement).toHaveTextContent(
      "New features: Magical Cunning",
    );
  });

  it("shows a roll as it lands and stores the face rolled", async () => {
    renderSeeded(warlock(1));
    await open();
    fireEvent.click(within(dialog()).getByRole("button", { name: "Roll (d8)" }));
    expect(within(dialog()).getByText(/Rolled 5 on the d8/)).toBeVisible();
    fireEvent.click(applyButton());
    await waitFor(() => expect(writes).toHaveBeenCalledTimes(1));
    expect(sent().levels.at(-1)).toEqual({ class: WARLOCK, rolled: 5 });
  });

  it("writes nothing when abandoned part way", async () => {
    renderSeeded(warlock(1));
    await open();
    fireEvent.click(within(dialog()).getByRole("button", { name: "Average (5)" }));
    fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(writes).not.toHaveBeenCalled();
  });

  it("asks for the subclass at the class's subclass level and stores it on that level", async () => {
    renderSeeded(warlock(2));
    await open();
    fireEvent.click(within(dialog()).getByRole("button", { name: "Average (5)" }));
    expect(applyButton()).toHaveAttribute("aria-disabled", "true");

    choose("Warlock subclass", "Fiend Patron");
    expect(await within(dialog()).findByText(/Dark One's Blessing/)).toBeVisible();
    fireEvent.click(applyButton());
    await waitFor(() => expect(writes).toHaveBeenCalledTimes(1));
    expect(sent().levels.at(-1)).toEqual({ class: WARLOCK, subclass: XPHB("Fiend Patron") });
  });

  it("offers a homebrew subclass beside the catalog's, marked, and stores it by id", async () => {
    renderSeeded(warlock(2));
    await open();
    fireEvent.click(within(dialog()).getByRole("button", { name: "Average (5)" }));

    choose("Warlock subclass", "Hexblade Patron (homebrew)");
    await waitFor(() => expect(applyButton()).not.toHaveAttribute("aria-disabled", "true"));
    fireEvent.click(applyButton());
    await waitFor(() => expect(writes).toHaveBeenCalledTimes(1));
    expect(sent().levels.at(-1)).toEqual({
      class: WARLOCK,
      subclass: { homebrewId: HEXBLADE.id },
    });
  });

  it("offers a homebrew class's homebrew subclasses at the level it names", async () => {
    const warden = { class: { homebrewId: WARDEN.id } };
    renderSeeded(warlock(2, { levels: [warden, warden] }));
    await open();
    fireEvent.click(within(dialog()).getByRole("button", { name: "Average (6)" }));
    await within(dialog()).findByRole("combobox", { name: "Warden subclass" });
    choose("Warden subclass", "Oath of Roots (homebrew)");
    await waitFor(() => expect(applyButton()).not.toHaveAttribute("aria-disabled", "true"));
    fireEvent.click(applyButton());
    await waitFor(() => expect(writes).toHaveBeenCalledTimes(1));
    expect(sent().levels.at(-1)).toEqual({
      ...warden,
      subclass: { homebrewId: OATH_OF_ROOTS.id },
    });
  });

  it("asks for the options a homebrew class's count adds, and writes them under the class", async () => {
    const marshal = { class: { homebrewId: MARSHAL.id } };
    renderSeeded(warlock(1, { levels: [marshal] }));
    await open();
    const region = await within(dialog()).findByRole("region", {
      name: "New Maneuver (Battle Master)",
    });
    expect(region).toHaveTextContent("Choose 1 — 0 selected");
    fireEvent.click(within(dialog()).getByRole("button", { name: "Average (6)" }));
    expect(applyButton()).toHaveAttribute("aria-disabled", "true");

    await pickSpell("Add a maneuver", "Parry");
    await waitFor(() => expect(applyButton()).toHaveAttribute("aria-disabled", "false"));
    fireEvent.click(applyButton());
    await waitFor(() => expect(writes).toHaveBeenCalledTimes(1));
    expect(sent().optionalFeatures).toEqual([
      {
        ref: { name: "Parry", source: "PHB" },
        featureType: "MV:B",
        grantedBy: { kind: "class", ref: marshal.class },
        level: 2,
      },
    ]);
  });

  it("asks only for the options a homebrew class's count rises by", async () => {
    const marshal = { class: { homebrewId: MARSHAL.id } };
    const parry = {
      ref: { name: "Parry", source: "PHB" },
      featureType: "MV:B",
      grantedBy: { kind: "class" as const, ref: marshal.class },
      level: 2,
    };
    renderSeeded(
      warlock(4, { levels: [marshal, marshal, marshal, marshal], optionalFeatures: [parry] }),
    );
    await open();
    const region = await within(dialog()).findByRole("region", {
      name: "New Maneuver (Battle Master)",
    });
    expect(region).toHaveTextContent("Choose 1 — 0 selected");
  });

  it("levels a homebrew class cited by name and source as one cited by id, keeping the citation", async () => {
    ROWS["/api/homebrew/classes"] = [MARSHAL];
    const marshal = { class: { name: "Marshal", source: "HB" } };
    renderSeeded(warlock(1, { levels: [marshal] }));
    await open();
    const region = await within(dialog()).findByRole("region", {
      name: "New Maneuver (Battle Master)",
    });
    expect(region).toHaveTextContent("Choose 1 — 0 selected");
    fireEvent.click(within(dialog()).getByRole("button", { name: "Average (6)" }));
    await pickSpell("Add a maneuver", "Parry");
    await waitFor(() => expect(applyButton()).toHaveAttribute("aria-disabled", "false"));
    fireEvent.click(applyButton());
    await waitFor(() => expect(writes).toHaveBeenCalledTimes(1));
    expect(sent().levels.at(-1)).toEqual(marshal);
  });

  it.each([
    ["by name and source", { name: "Nobody", source: "HB" }],
    ["by an id no row holds", { homebrewId: "hb_gone" }],
  ])("says a homebrew class cited %s cannot take the level", async (_, cls) => {
    renderSeeded(warlock(1, { levels: [{ class: cls }] }));
    fireEvent.click(screen.getByRole("button", { name: "Level up" }));
    expect(await within(dialog()).findByText(/has no hit die the sheet can read/)).toBeVisible();
    expect(within(dialog()).queryByText("Loading the class…")).toBeNull();
  });

  it("asks only for the options a held homebrew subclass's count rises by", async () => {
    const held = { class: WARLOCK, subclass: { homebrewId: BLADEWARD.id } };
    renderSeeded(warlock(3, { levels: [{ class: WARLOCK }, { class: WARLOCK }, held] }));
    await open();
    const region = await within(dialog()).findByRole("region", {
      name: "New Maneuver (Battle Master)",
    });
    expect(region).toHaveTextContent("Choose 1 — 0 selected");
  });

  it("asks for the options a homebrew subclass picked this level counts, under it and its class", async () => {
    renderSeeded(warlock(2));
    await open();
    fireEvent.click(within(dialog()).getByRole("button", { name: "Average (5)" }));
    choose("Warlock subclass", "Bladeward Patron (homebrew)");
    const region = await within(dialog()).findByRole("region", {
      name: "New Maneuver (Battle Master)",
    });
    expect(region).toHaveTextContent("Choose 2 — 0 selected");

    for (const name of ["Parry", "Riposte"]) {
      await pickSpell("Add a maneuver", name);
      await within(dialog()).findByRole("button", { name: `Remove ${name}` });
    }
    await waitFor(() => expect(applyButton()).toHaveAttribute("aria-disabled", "false"));
    fireEvent.click(applyButton());
    await waitFor(() => expect(writes).toHaveBeenCalledTimes(1));
    expect(sent().optionalFeatures).toEqual(
      ["Parry", "Riposte"].map((name) => ({
        ref: { name, source: "PHB" },
        featureType: "MV:B",
        grantedBy: { kind: "subclass", ref: { homebrewId: BLADEWARD.id }, class: WARLOCK },
        level: 3,
      })),
    );
  });

  describe("a repeatable invocation", () => {
    const blast = (source: string, cantrip?: string) => ({
      ref: { name: "Agonizing Blast", source },
      featureType: "EI",
      grantedBy: { kind: "class" as const, ref: WARLOCK },
      level: 2,
      ...(cantrip && { spell: XPHB(cantrip) }),
    });
    const armor = { ...blast("XPHB"), ref: XPHB("Armor of Shadows") };
    const invocations = ["Agonizing Blast|XPHB", "Agonizing Blast|PHB", "Armor of Shadows|XPHB"];

    beforeEach(() => {
      SEARCH.optfeature = invocations.map((key) => {
        const [name, source] = key.split("|");
        return {
          type: "optfeature",
          name,
          source,
          edition: source === "PHB" ? "classic" : "one",
          optionalFeature: { prerequisites: [] },
        };
      });
    });
    afterEach(() => {
      SEARCH.optfeature = OPTFEATURES;
    });

    async function invocationOptions() {
      fireEvent.focus(
        within(dialog()).getByRole("combobox", { name: "Add an eldritch invocation" }),
      );
      const list = await within(dialog()).findByRole("listbox");
      await waitFor(() => expect(within(list).getAllByRole("option")).toHaveLength(3));
      return within(list).getAllByRole("option");
    }

    it("offers Agonizing Blast (XPHB) again once every taking has its cantrip, and adds a taking", async () => {
      const held = [blast("XPHB", "Eldritch Blast"), blast("PHB"), armor];
      const patron = { class: WARLOCK, subclass: XPHB("Fiend Patron") };
      const levels = [{ class: WARLOCK }, { class: WARLOCK }, patron, { class: WARLOCK }];
      renderSeeded(warlock(4, { optionalFeatures: held, levels }));
      await open();
      const [xphb, phb, shadows] = await invocationOptions();
      expect(phb).toHaveTextContent("Chosen already");
      expect(shadows).toHaveTextContent("Chosen already");
      expect(xphb).not.toHaveTextContent("Chosen already");
      fireEvent.click(xphb as HTMLElement);

      const region = within(dialog()).getByRole("region", { name: "New Eldritch Invocation" });
      const removeBlast = () =>
        within(region).findByRole("button", { name: "Remove Agonizing Blast" });
      expect(await removeBlast()).toBeVisible();
      const [again] = await invocationOptions();
      expect(again).toHaveTextContent("Chosen already");

      fireEvent.click(await removeBlast());
      const [freed] = await invocationOptions();
      expect(freed).not.toHaveTextContent("Chosen already");
      fireEvent.click(freed as HTMLElement);
      await removeBlast();

      fireEvent.click(within(dialog()).getByRole("button", { name: "Average (5)" }));
      await waitFor(() => expect(applyButton()).toHaveAttribute("aria-disabled", "false"));
      fireEvent.click(applyButton());
      await waitFor(() => expect(writes).toHaveBeenCalledTimes(1));
      expect(sent().optionalFeatures).toEqual([...held, { ...blast("XPHB"), level: 5 }]);
    });

    it("marks Agonizing Blast (XPHB) chosen already while a taking has no cantrip", async () => {
      renderSeeded(warlock(4, { optionalFeatures: [blast("XPHB")] }));
      await open();
      const [xphb] = await invocationOptions();
      expect(xphb).toHaveTextContent("Chosen already");
    });
  });

  it("asks for the improvement and each feature's option the level brings", async () => {
    const fiend = warlock(3);
    renderSeeded({
      ...fiend,
      definition: {
        ...fiend.definition,
        levels: [
          { class: WARLOCK },
          { class: WARLOCK },
          { class: WARLOCK, subclass: XPHB("Fiend Patron") },
        ],
      },
    });
    await open();
    fireEvent.click(within(dialog()).getByRole("button", { name: "Average (5)" }));
    await within(dialog()).findByRole("combobox", { name: "Level 4 choice" });
    choose("Level 4 choice", "Alert");
    expect(applyButton()).toHaveAttribute("aria-disabled", "true");

    choose("Pact Choice", "Pact of the Tome");
    fireEvent.click(applyButton());
    await waitFor(() => expect(writes).toHaveBeenCalledTimes(1));
    expect(sent().feats).toContainEqual({
      ref: XPHB("Alert"),
      grantedBy: { kind: "class", ref: WARLOCK },
      level: 4,
    });
    expect(sent().featureChoices).toEqual([
      {
        feature: { className: "Warlock", classSource: "XPHB", ...XPHB("Pact Choice"), level: 4 },
        options: [XPHB("Pact of the Tome")],
      },
    ]);
  });

  it("takes back the choices made for one class when the level goes to another", async () => {
    const base = warlock(3);
    renderSeeded({
      ...base,
      definition: { ...base.definition, levels: [{ class: FIGHTER }, ...base.definition.levels] },
    });
    await open();
    fireEvent.click(within(dialog()).getByRole("button", { name: "Roll (d8)" }));
    await within(dialog()).findByRole("combobox", { name: "Level 5 choice" });
    choose("Level 5 choice", "Alert");
    choose("Pact Choice", "Pact of the Tome");

    choose("Class", "Fighter 1 → 2");
    expect(await within(dialog()).findByText(/Action Surge/)).toBeVisible();
    expect(within(dialog()).queryByRole("combobox", { name: "Pact Choice" })).toBeNull();
    expect(within(dialog()).getByRole("button", { name: "Roll (d10)" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    fireEvent.click(within(dialog()).getByRole("button", { name: "Average (6)" }));
    fireEvent.click(applyButton());
    await waitFor(() => expect(writes).toHaveBeenCalledTimes(1));
    expect(sent().levels.at(-1)).toEqual({ class: FIGHTER });
    expect(sent().feats).toEqual([]);
    expect(sent().featureChoices).toEqual([]);
  });

  it("resumes a draft saved before a reload, its stored face read as Custom", async () => {
    const character = warlock(1);
    const draft = {
      ...character.definition,
      levels: [{ class: WARLOCK }, { class: WARLOCK, rolled: 6 }],
    };
    localStorage.setItem(`draft:level-up:1:${character.updatedAt}`, JSON.stringify(draft));
    renderSeeded(character);
    fireEvent.click(screen.getByRole("button", { name: "Level up" }));

    expect(await within(dialog()).findByRole("button", { name: "Custom" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(within(dialog()).getByRole("spinbutton", { name: "Rolled value, 1 to 8" })).toHaveValue(
      6,
    );
    await waitFor(() => expect(applyButton()).toHaveAttribute("aria-disabled", "false"));
  });

  it("never resumes a draft saved before a later edit to the character", async () => {
    const character = warlock(1);
    const draft = {
      ...character.definition,
      levels: [{ class: WARLOCK }, { class: WARLOCK, rolled: 6 }],
    };
    localStorage.setItem("draft:level-up:1:2023-12-31T00:00:00.000Z", JSON.stringify(draft));
    renderSeeded(character);
    await open();

    expect(within(dialog()).getByRole("button", { name: "Custom" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(applyButton()).toHaveAttribute("aria-disabled", "true");
  });

  it("writes a typed face, and holds Apply on one the die cannot show", async () => {
    renderSeeded(warlock(1));
    await open();
    fireEvent.click(within(dialog()).getByRole("button", { name: "Custom" }));
    const face = within(dialog()).getByRole("spinbutton", { name: "Rolled value, 1 to 8" });

    fireEvent.change(face, { target: { value: "9" } });
    expect(face).toHaveAccessibleDescription("Type a whole number from 1 to 8.");
    expect(applyButton()).toHaveAttribute("aria-disabled", "true");

    fireEvent.change(face, { target: { value: "7" } });
    fireEvent.click(applyButton());
    await waitFor(() => expect(writes).toHaveBeenCalledTimes(1));
    expect(sent().levels.at(-1)).toEqual({ class: WARLOCK, rolled: 7, typed: true });
  });

  it("asks for a subclass a class passed its subclass level without", async () => {
    renderSeeded(warlock(3));
    await open();
    choose("Warlock subclass", "Fiend Patron");
    fireEvent.click(await within(dialog()).findByRole("button", { name: "Average (5)" }));
    await within(dialog()).findByRole("combobox", { name: "Fiend Gift" });
    const features = within(dialog()).getByText("New features:").parentElement;
    expect(features).toHaveTextContent("Fiend Gift");
    expect(features).toHaveTextContent("Dark One's Blessing");
    choose("Level 4 choice", "Alert");
    choose("Pact Choice", "Pact of the Tome");
    expect(applyButton()).toHaveAttribute("aria-disabled", "true");

    choose("Fiend Gift", "Hellfire");
    fireEvent.click(applyButton());
    await waitFor(() => expect(writes).toHaveBeenCalledTimes(1));
    expect(sent().levels.at(-1)).toEqual({ class: WARLOCK, subclass: XPHB("Fiend Patron") });
    expect(sent().featureChoices).toContainEqual({
      feature: {
        className: "Warlock",
        classSource: "XPHB",
        subclass: { shortName: "Fiend", source: "XPHB" },
        ...XPHB("Fiend Gift"),
        level: 3,
      },
      options: [XPHB("Hellfire")],
    });
  });

  it("refuses to write over an edit the server holds since the dialog opened, then reloads", async () => {
    const character = warlock(1);
    renderSeeded(character);
    await open();
    fireEvent.click(within(dialog()).getByRole("button", { name: "Average (5)" }));
    editElsewhere({ feats: [{ ref: XPHB("Alert") }] });
    fireEvent.click(applyButton());

    await waitFor(() =>
      expect(within(dialog()).getByRole("alert")).toHaveTextContent("The character changed"),
    );
    expect(new Headers(writes.mock.calls[0]?.[1]?.headers).get("If-Unmodified-Since")).toBe(
      new Date(character.updatedAt).toUTCString(),
    );
    expect(server.definition.levels).toHaveLength(1);

    fireEvent.click(within(dialog()).getByRole("button", { name: "Reload" }));
    await waitFor(() =>
      expect(within(dialog()).getByRole("button", { name: "Average (5)" })).toHaveAttribute(
        "aria-pressed",
        "false",
      ),
    );
    expect(within(dialog()).queryByRole("button", { name: "Reload" })).toBeNull();
    fireEvent.click(within(dialog()).getByRole("button", { name: "Average (5)" }));
    await waitFor(() => expect(applyButton()).toHaveAttribute("aria-disabled", "false"));
    fireEvent.click(applyButton());
    await waitFor(() => expect(writes).toHaveBeenCalledTimes(2));
    await within(dialog()).findByText("Level up applied");
    expect(sent().levels).toHaveLength(2);
    expect(sent().feats).toEqual([{ ref: XPHB("Alert") }]);
  });

  it("says so in the alert line where Reload cannot read the character", async () => {
    renderSeeded(warlock(1));
    await open();
    fireEvent.click(within(dialog()).getByRole("button", { name: "Average (5)" }));
    editElsewhere({ feats: [{ ref: XPHB("Alert") }] });
    fireEvent.click(applyButton());
    readable = false;

    fireEvent.click(await within(dialog()).findByRole("button", { name: "Reload" }));
    await waitFor(() =>
      expect(within(dialog()).getByRole("alert")).toHaveTextContent("Reload failed: offline"),
    );
    expect(within(dialog()).getByRole("button", { name: "Reload" })).toBeVisible();
  });

  describe("a level in a class the character does not hold yet", () => {
    it("offers each class in the one Class list, a held class only as its next level", async () => {
      renderSeeded(warlock(1));
      await open();
      fireEvent.click(within(dialog()).getByRole("combobox", { name: "Class" }));
      await within(dialog()).findByRole("option", { name: "Rogue (new) → 1" });
      expect(
        within(dialog())
          .getAllByRole("option")
          .map((option) => option.textContent),
      ).toEqual(["Warlock 1 → 2", "Rogue (new) → 1", "Paladin (new) → 1", "Bard (new) → 1"]);
    });

    it("lands the class's multiclass gains and the skill picked, and reports each prerequisite met", async () => {
      const held = { ref: XPHB("Stealth"), level: "proficient" as const };
      const vex = warlock(1);
      renderSeeded(
        warlock(1, {
          proficiencies: { ...vex.definition.proficiencies, skills: [held] },
        }),
      );
      await open();
      await multiclassInto("Rogue");

      expect(await within(dialog()).findByText(/Rogue needs Dexterity 13/)).toHaveTextContent(
        "Rogue needs Dexterity 13: met",
      );
      expect(
        within(dialog()).getByText("Multiclassing into Rogue grants: Light, Thieves' Tools"),
      ).toBeVisible();
      const skills = await within(dialog()).findByRole("group", { name: "Skill from Rogue" });
      expect(
        within(skills)
          .getAllByRole("checkbox")
          .map((box) => box.parentElement?.textContent),
      ).toEqual(["Acrobatics"]);
      expect(within(dialog()).getByText(/Sneak Attack/)).toBeVisible();

      fireEvent.click(within(dialog()).getByRole("button", { name: "Average (5)" }));
      expect(applyButton()).toHaveAttribute("aria-disabled", "true");
      fireEvent.click(within(skills).getByRole("checkbox", { name: "Acrobatics" }));
      fireEvent.click(applyButton());

      await waitFor(() => expect(writes).toHaveBeenCalledTimes(1));
      expect(sent().levels).toEqual([{ class: WARLOCK }, { class: ROGUE }]);
      expect(sent().proficiencies).toMatchObject({
        skills: [held, { ref: XPHB("Acrobatics"), level: "proficient" }],
        armor: ["Light"],
        tools: [{ name: "Thieves' Tools", level: "proficient" }],
        savingThrows: [],
      });
      expect(sent().departures).toEqual([]);
    });

    it("reports a prerequisite the scores leave unmet without refusing the level, and notes it", async () => {
      renderSeeded(warlock(1));
      await open();
      await multiclassInto("Paladin");

      expect(
        await within(dialog()).findByText(/Paladin needs Strength 13 and Charisma 13/),
      ).toHaveTextContent("not met");
      fireEvent.click(within(dialog()).getByRole("button", { name: "Average (6)" }));
      expect(applyButton()).toHaveAttribute("aria-disabled", "false");
      fireEvent.click(applyButton());

      await waitFor(() => expect(writes).toHaveBeenCalledTimes(1));
      expect(sent().proficiencies).toMatchObject({
        armor: ["Light", "Medium", "Shield"],
        weapons: ["Martial"],
      });
      expect(sent().departures).toEqual([
        {
          field: "levels.1.class",
          note: "Multiclassing in or out of Paladin needs Strength 13 and Charisma 13.",
        },
      ]);
    });

    it("takes back the class's gains and picks when the level goes back to a held class", async () => {
      renderSeeded(warlock(1));
      await open();
      await multiclassInto("Rogue");
      const skills = await within(dialog()).findByRole("group", { name: "Skill from Rogue" });
      fireEvent.click(within(skills).getByRole("checkbox", { name: "Stealth" }));

      choose("Class", "Warlock 1 → 2");
      fireEvent.click(within(dialog()).getByRole("button", { name: "Average (5)" }));
      fireEvent.click(applyButton());

      await waitFor(() => expect(writes).toHaveBeenCalledTimes(1));
      expect(sent().levels).toEqual([{ class: WARLOCK }, { class: WARLOCK }]);
      expect(sent().proficiencies.skills).toEqual([]);
      expect(sent().proficiencies.armor).toEqual([]);
    });

    it("waits on the instrument a class's tool pick asks for, and lands the one checked", async () => {
      renderSeeded(warlock(1));
      await open();
      await multiclassInto("Bard");
      const instruments = await within(dialog()).findByRole("group", { name: "Tool from Bard" });
      await within(instruments).findByRole("checkbox", { name: "Lute" });
      fireEvent.click(within(dialog()).getByRole("checkbox", { name: "Acrobatics" }));
      fireEvent.click(within(dialog()).getByRole("button", { name: "Average (5)" }));
      expect(applyButton()).toHaveAttribute("aria-disabled", "true");

      fireEvent.click(within(instruments).getByRole("checkbox", { name: "Flute" }));
      fireEvent.click(applyButton());

      await waitFor(() => expect(writes).toHaveBeenCalledTimes(1));
      expect(sent().proficiencies.tools).toEqual([{ name: "Flute", level: "proficient" }]);
    });

    it("says so where what the class offers fails to load, and holds Apply", async () => {
      renderSeeded(warlock(1));
      searchable = false;
      await open();
      await multiclassInto("Rogue");
      expect(
        await within(dialog()).findByText(/Couldn't load what multiclassing into Rogue offers/),
      ).toBeVisible();
      fireEvent.click(within(dialog()).getByRole("button", { name: "Average (5)" }));
      expect(applyButton()).toHaveAttribute("aria-disabled", "true");
    });
  });

  describe("spells", () => {
    it("asks for the cantrips and spells a level adds from the class's list, and writes them with the level", async () => {
      renderSeeded(sorcerer(3));
      await open();
      fireEvent.click(within(dialog()).getByRole("button", { name: "Average (4)" }));
      const cantrips = await within(dialog()).findByRole("region", { name: "New cantrips" });
      expect(cantrips).toHaveTextContent("Choose 1 — 0 selected");
      expect(within(dialog()).getByRole("region", { name: "New spells" })).toHaveTextContent(
        "Choose 1 — 0 selected",
      );

      await pickSpell("Add a cantrip", "Fire Bolt");
      await waitFor(() => expect(cantrips).toHaveTextContent("Choose 1 — 1 selected"));
      expect(applyButton()).toHaveAttribute("aria-disabled", "true");

      fireEvent.focus(within(dialog()).getByRole("combobox", { name: "Add a spell" }));
      const list = await within(dialog()).findByRole("listbox", { name: "Add a spell" });
      await waitFor(() =>
        expect(within(list).getByRole("option", { name: /Shield/ })).toHaveTextContent(
          "Known already",
        ),
      );
      expect(within(list).queryByRole("option", { name: /Fireball/ })).toBeNull();
      expect(Object.fromEntries(spellSearches.at(-1) ?? [])).toMatchObject({
        class: "Sorcerer|PHB",
        classLevel: "4",
        minLevel: "1",
        maxLevel: "2",
      });
      fireEvent.click(within(list).getByRole("option", { name: /Misty Step/ }));
      await waitFor(() => expect(applyButton()).toHaveAttribute("aria-disabled", "false"));

      fireEvent.click(applyButton());
      await waitFor(() => expect(writes).toHaveBeenCalledTimes(1));
      expect(writes).toHaveBeenCalledTimes(1);
      expect(sent().levels).toHaveLength(4);
      expect(sent().spells).toEqual([
        { ref: { name: "Shield", source: "PHB" }, prepared: false },
        {
          ref: { name: "Fire Bolt", source: "PHB" },
          prepared: false,
          origin: SORCERER,
          pickedAt: 4,
        },
        {
          ref: { name: "Misty Step", source: "PHB" },
          prepared: false,
          origin: SORCERER,
          pickedAt: 4,
        },
      ]);
    });

    it("offers spells off the class's list and of any level past the escape", async () => {
      renderSeeded(sorcerer(3));
      await open();
      await within(dialog()).findByRole("region", { name: "New spells" });
      fireEvent.click(
        within(dialog()).getByRole("checkbox", {
          name: "Offer spells off the Sorcerer list, and of any level",
        }),
      );
      await pickSpell("Add a spell", "Fireball");
      await within(dialog()).findByRole("button", { name: "Remove Fireball" });
      const search = Object.fromEntries(spellSearches.at(-1) ?? []);
      expect(search).toMatchObject({ minLevel: "1", maxLevel: "9" });
      expect(search).not.toHaveProperty("class");
    });

    it("asks for the spells a subclass feature lets the character choose, and writes them under the class", async () => {
      const base = sorcerer(2);
      renderSeeded({
        ...base,
        definition: {
          ...base.definition,
          spells: [],
          levels: [{ class: KNIGHT_FIGHTER }, { class: KNIGHT_FIGHTER }],
        },
      });
      await open();
      choose("Fighter subclass", "Lorekeeper");
      const picks = await within(dialog()).findByRole("region", {
        name: "Cantrips from Lorekeeper",
      });
      expect(picks).toHaveTextContent("Choose 2 — 0 selected");
      fireEvent.click(within(dialog()).getByRole("button", { name: "Average (6)" }));
      expect(applyButton()).toHaveAttribute("aria-disabled", "true");

      await pickSpell("Add a cantrip", "Fire Bolt");
      expect(Object.fromEntries(spellSearches.at(-1) ?? [])).toMatchObject({
        offerGrantor: "subclass",
        offer: "Lorekeeper|PHB",
        offerParent: "Fighter|PHB",
        offerLevel: "3",
        minLevel: "0",
        maxLevel: "0",
      });
      await waitFor(() => expect(picks).toHaveTextContent("Choose 2 — 1 selected"));
      await pickSpell("Add a cantrip", "Prestidigitation");
      await waitFor(() => expect(applyButton()).toHaveAttribute("aria-disabled", "false"));

      fireEvent.click(applyButton());
      await waitFor(() => expect(writes).toHaveBeenCalledTimes(1));
      expect(sent().spells).toEqual([
        {
          ref: { name: "Fire Bolt", source: "PHB" },
          prepared: false,
          origin: KNIGHT_FIGHTER,
          pickedAt: 3,
        },
        {
          ref: { name: "Prestidigitation", source: "PHB" },
          prepared: false,
          origin: KNIGHT_FIGHTER,
          pickedAt: 3,
        },
      ]);
    });

    it("offers a cantrip or a spell to a subclass pick whose filter admits both, and writes either under the class", async () => {
      const base = sorcerer(2);
      renderSeeded({
        ...base,
        definition: {
          ...base.definition,
          spells: [],
          levels: [{ class: KNIGHT_FIGHTER }, { class: KNIGHT_FIGHTER }],
        },
      });
      await open();
      choose("Fighter subclass", "Loresinger");
      const picks = await within(dialog()).findByRole("region", {
        name: "Spells from Loresinger",
      });
      expect(picks).toHaveTextContent("Choose 2 — 0 selected");
      expect(
        within(dialog()).queryByRole("region", { name: "Cantrips from Loresinger" }),
      ).toBeNull();
      fireEvent.click(within(dialog()).getByRole("button", { name: "Average (6)" }));

      await pickSpell("Add a spell", "Prestidigitation");
      expect(Object.fromEntries(spellSearches.at(-1) ?? [])).toMatchObject({
        offer: "Loresinger|PHB",
        minLevel: "0",
        maxLevel: "9",
      });
      await waitFor(() => expect(picks).toHaveTextContent("Choose 2 — 1 selected"));
      expect(applyButton()).toHaveAttribute("aria-disabled", "true");
      await pickSpell("Add a spell", "Magic Missile");
      await waitFor(() => expect(applyButton()).toHaveAttribute("aria-disabled", "false"));

      fireEvent.click(applyButton());
      await waitFor(() => expect(writes).toHaveBeenCalledTimes(1));
      expect(sent().spells).toEqual([
        {
          ref: { name: "Prestidigitation", source: "PHB" },
          prepared: false,
          origin: KNIGHT_FIGHTER,
          pickedAt: 3,
        },
        {
          ref: { name: "Magic Missile", source: "PHB" },
          prepared: false,
          origin: KNIGHT_FIGHTER,
          pickedAt: 3,
        },
      ]);
    });

    it("stops offering cantrips once each pick that admits one holds one", async () => {
      const base = sorcerer(2);
      renderSeeded({
        ...base,
        definition: {
          ...base.definition,
          spells: [],
          levels: [{ class: KNIGHT_FIGHTER }, { class: KNIGHT_FIGHTER }],
        },
      });
      await open();
      choose("Fighter subclass", "Halfsinger");
      const picks = await within(dialog()).findByRole("region", { name: "Spells from Halfsinger" });
      await pickSpell("Add a spell", "Prestidigitation");
      expect(Object.fromEntries(spellSearches.at(-1) ?? [])).toMatchObject({ minLevel: "0" });
      await waitFor(() => expect(picks).toHaveTextContent("Choose 2 — 1 selected"));
      await pickSpell("Add a spell", "Magic Missile");
      expect(Object.fromEntries(spellSearches.at(-1) ?? [])).toMatchObject({ minLevel: "1" });
    });

    it("shows a cantrip past the picks that admit one among the spells, and holds Apply", async () => {
      const base = sorcerer(2);
      renderSeeded({
        ...base,
        definition: {
          ...base.definition,
          spells: [],
          levels: [{ class: KNIGHT_FIGHTER }, { class: KNIGHT_FIGHTER }],
        },
      });
      await open();
      choose("Fighter subclass", "Threesinger");
      const spells = await within(dialog()).findByRole("region", {
        name: "Spells from Threesinger",
      });
      fireEvent.click(within(dialog()).getByRole("button", { name: "Average (6)" }));
      for (const cantrip of ["Fire Bolt", "Prestidigitation", "Light"]) {
        await pickSpell("Add a cantrip", cantrip);
        await within(dialog()).findByRole("button", { name: `Remove ${cantrip}` });
      }
      await waitFor(() => expect(spells).toHaveTextContent("Choose 2 — 2 selected"));
      expect(within(spells).getByRole("button", { name: "Remove Light" })).toBeVisible();
      expect(applyButton()).toHaveAttribute("aria-disabled", "true");

      fireEvent.click(within(spells).getByRole("button", { name: "Remove Light" }));
      await pickSpell("Add a spell", "Magic Missile");
      await waitFor(() => expect(applyButton()).toHaveAttribute("aria-disabled", "false"));
    });

    it("asks for the skill a subclass feature grants, stores it under the feature, and takes it back with the subclass", async () => {
      const base = sorcerer(2);
      renderSeeded({
        ...base,
        definition: {
          ...base.definition,
          levels: [{ class: KNIGHT_FIGHTER }, { class: KNIGHT_FIGHTER }],
        },
      });
      await open();
      choose("Fighter subclass", "Cavalier");
      await within(dialog()).findByRole("combobox", {
        name: "Bonus Proficiency skill or language",
      });
      choose("Bonus Proficiency skill or language", "Insight");
      expect(
        within(dialog()).getByRole("combobox", { name: "Bonus Proficiency skill or language" }),
      ).toHaveTextContent("Insight");

      choose("Fighter subclass", "Champion");
      await waitFor(() =>
        expect(
          within(dialog()).queryByRole("combobox", { name: "Bonus Proficiency skill or language" }),
        ).toBeNull(),
      );
      choose("Fighter subclass", "Cavalier");
      expect(
        await within(dialog()).findByRole("combobox", {
          name: "Bonus Proficiency skill or language",
        }),
      ).toHaveTextContent("Choose skill or language");
      choose("Bonus Proficiency skill or language", "Insight");
      fireEvent.click(within(dialog()).getByRole("button", { name: "Average (6)" }));
      fireEvent.click(applyButton());
      await waitFor(() => expect(writes).toHaveBeenCalledTimes(1));
      expect(sent().featureChoices).toEqual([
        {
          feature: {
            name: "Bonus Proficiency",
            source: "XGE",
            className: "Fighter",
            classSource: "PHB",
            subclass: { shortName: "Cavalier", source: "XGE" },
            level: 3,
          },
          options: [],
          picks: { skills: ["insight"] },
        },
      ]);
    });

    it("takes back the spells picked when the subclass changes", async () => {
      const base = sorcerer(2);
      renderSeeded({
        ...base,
        definition: {
          ...base.definition,
          levels: [{ class: KNIGHT_FIGHTER }, { class: KNIGHT_FIGHTER }],
        },
      });
      await open();
      choose("Fighter subclass", "Eldritch Knight");
      const cantrips = await within(dialog()).findByRole("region", { name: "New cantrips" });
      expect(cantrips).toHaveTextContent("Choose 2 — 0 selected");
      expect(within(dialog()).getByRole("region", { name: "New spells" })).toHaveTextContent(
        "Choose 3 — 0 selected",
      );
      await pickSpell("Add a cantrip", "Fire Bolt");
      await within(dialog()).findByRole("button", { name: "Remove Fire Bolt" });

      choose("Fighter subclass", "Champion");
      await waitFor(() =>
        expect(within(dialog()).queryByRole("region", { name: "New cantrips" })).toBeNull(),
      );
      fireEvent.click(within(dialog()).getByRole("button", { name: "Average (6)" }));
      fireEvent.click(applyButton());
      await waitFor(() => expect(writes).toHaveBeenCalledTimes(1));
      expect(sent().spells).toEqual([{ ref: { name: "Shield", source: "PHB" }, prepared: false }]);
    });

    it("asks for each optional feature the level entitles the character to, and writes them under the subclass", async () => {
      const base = sorcerer(2);
      renderSeeded({
        ...base,
        definition: {
          ...base.definition,
          levels: [{ class: KNIGHT_FIGHTER }, { class: KNIGHT_FIGHTER }],
        },
      });
      await open();
      choose("Fighter subclass", "Battle Master");
      const maneuvers = await within(dialog()).findByRole("region", {
        name: "New Maneuver (Battle Master)",
      });
      expect(maneuvers).toHaveTextContent("Choose 3 — 0 selected");
      fireEvent.click(within(dialog()).getByRole("button", { name: "Average (6)" }));
      for (const name of ["Parry", "Riposte"]) {
        await pickSpell("Add a maneuver", name);
        await within(dialog()).findByRole("button", { name: `Remove ${name}` });
      }
      expect(applyButton()).toHaveAttribute("aria-disabled", "true");

      await pickSpell("Add a maneuver", "Feint");
      await waitFor(() => expect(applyButton()).toHaveAttribute("aria-disabled", "false"));
      fireEvent.click(applyButton());
      await waitFor(() => expect(writes).toHaveBeenCalledTimes(1));
      const grantedBy = {
        kind: "subclass",
        ref: { name: "Battle Master", source: "PHB" },
        class: KNIGHT_FIGHTER,
      };
      expect(sent().optionalFeatures).toEqual(
        ["Parry", "Riposte", "Feint"].map((name) => ({
          ref: { name, source: "PHB" },
          featureType: "MV:B",
          grantedBy,
          level: 3,
        })),
      );
      expect(
        await within(dialog()).findByText("Maneuver (Battle Master) options known"),
      ).toBeVisible();
    });

    it("takes back the optional features picked when the subclass changes", async () => {
      const base = sorcerer(2);
      renderSeeded({
        ...base,
        definition: {
          ...base.definition,
          levels: [{ class: KNIGHT_FIGHTER }, { class: KNIGHT_FIGHTER }],
        },
      });
      await open();
      choose("Fighter subclass", "Battle Master");
      await within(dialog()).findByRole("region", { name: "New Maneuver (Battle Master)" });
      await pickSpell("Add a maneuver", "Parry");
      await within(dialog()).findByRole("button", { name: "Remove Parry" });

      choose("Fighter subclass", "Champion");
      await waitFor(() =>
        expect(
          within(dialog()).queryByRole("region", { name: "New Maneuver (Battle Master)" }),
        ).toBeNull(),
      );
      fireEvent.click(within(dialog()).getByRole("button", { name: "Average (6)" }));
      fireEvent.click(applyButton());
      await waitFor(() => expect(writes).toHaveBeenCalledTimes(1));
      expect(sent().optionalFeatures).toEqual([]);
    });

    it("takes back the spells picked when the level goes to another class", async () => {
      const base = sorcerer(3);
      renderSeeded({
        ...base,
        definition: { ...base.definition, levels: [{ class: FIGHTER }, ...base.definition.levels] },
      });
      await open();
      await within(dialog()).findByRole("region", { name: "New cantrips" });
      await pickSpell("Add a cantrip", "Fire Bolt");
      await within(dialog()).findByRole("button", { name: "Remove Fire Bolt" });

      choose("Class", "Fighter 1 → 2");
      fireEvent.click(await within(dialog()).findByRole("button", { name: "Average (6)" }));
      expect(within(dialog()).queryByRole("region", { name: "New cantrips" })).toBeNull();
      fireEvent.click(applyButton());
      await waitFor(() => expect(writes).toHaveBeenCalledTimes(1));
      expect(sent().spells).toEqual([{ ref: { name: "Shield", source: "PHB" }, prepared: false }]);
    });

    it.each([
      ["a 2014 Wizard", WIZARD, "classic"],
      ["a 2024 Wizard", XPHB("Wizard"), "one"],
    ] as const)(
      "asks %s for two spells for its spellbook and writes them with the level",
      async (_label, wizard, edition) => {
        const base = warlock(3);
        renderSeeded({
          ...base,
          edition,
          definition: {
            ...base.definition,
            edition,
            levels: Array.from({ length: 3 }, () => ({ class: wizard })),
          },
        });
        await open();
        fireEvent.click(within(dialog()).getByRole("button", { name: "Average (4)" }));
        const region = await within(dialog()).findByRole("region", {
          name: "Spells for your spellbook",
        });
        expect(region).toHaveTextContent("Choose 2 — 0 selected");
        expect(applyButton()).toHaveAttribute("aria-disabled", "true");

        await pickSpell("Add a spell", "Magic Missile");
        await within(dialog()).findByRole("button", { name: "Remove Magic Missile" });
        expect(applyButton()).toHaveAttribute("aria-disabled", "true");
        await pickSpell("Add a spell", "Mage Armor");
        await waitFor(() => expect(applyButton()).toHaveAttribute("aria-disabled", "false"));
        expect(Object.fromEntries(spellSearches.at(-1) ?? [])).toMatchObject({
          class: `Wizard|${wizard.source}`,
          classLevel: "4",
          maxLevel: "2",
        });

        fireEvent.click(applyButton());
        await waitFor(() => expect(writes).toHaveBeenCalledTimes(1));
        expect(sent().levels).toHaveLength(4);
        expect(sent().spells).toEqual([
          ...["Magic Missile", "Mage Armor"].map((name) => ({
            ref: { name, source: "PHB" },
            prepared: false,
            origin: wizard,
            pickedAt: 4,
          })),
        ]);
      },
    );

    it("asks a multiclass Wizard for its spellbook spells when the Wizard levels", async () => {
      const base = warlock(4);
      renderSeeded({
        ...base,
        edition: "classic",
        definition: {
          ...base.definition,
          edition: "classic",
          levels: [{ class: FIGHTER }, ...Array.from({ length: 3 }, () => ({ class: WIZARD }))],
        },
      });
      await open();
      choose("Class", "Wizard 3 → 4");
      fireEvent.click(await within(dialog()).findByRole("button", { name: "Average (4)" }));
      await within(dialog()).findByRole("region", { name: "Spells for your spellbook" });
      await pickSpell("Add a spell", "Magic Missile");
      await within(dialog()).findByRole("button", { name: "Remove Magic Missile" });
      await pickSpell("Add a spell", "Mage Armor");
      await waitFor(() => expect(applyButton()).toHaveAttribute("aria-disabled", "false"));

      choose("Class", "Fighter 1 → 2");
      fireEvent.click(await within(dialog()).findByRole("button", { name: "Average (6)" }));
      expect(
        within(dialog()).queryByRole("region", { name: "Spells for your spellbook" }),
      ).toBeNull();
    });

    it("asks a class that prepares its spells for none", async () => {
      const base = warlock(1);
      renderSeeded({ ...base, definition: { ...base.definition, levels: [{ class: CLERIC }] } });
      await open();
      fireEvent.click(within(dialog()).getByRole("button", { name: "Average (5)" }));
      await waitFor(() => expect(applyButton()).toHaveAttribute("aria-disabled", "false"));
      expect(within(dialog()).queryByRole("region", { name: "New spells" })).toBeNull();
      expect(within(dialog()).queryByRole("region", { name: "New cantrips" })).toBeNull();
    });
  });

  it("asks for Primal Knowledge's second skill at 10th level only under the optional class features rule", async () => {
    const barbarian = (optionalClassFeatures: boolean) => {
      const base = sorcerer(9);
      return {
        ...base,
        definition: {
          ...base.definition,
          levels: Array.from({ length: 9 }, () => ({ class: BARBARIAN })),
          spells: [],
          houseRules: { optionalClassFeatures },
        },
      };
    };
    const skill = { name: /Primal Knowledge/ };

    renderSeeded(barbarian(true));
    await open();
    expect(await within(dialog()).findAllByRole("combobox", skill)).not.toHaveLength(0);
    cleanup();

    renderSeeded(barbarian(false));
    await open();
    await within(dialog()).findByRole("button", { name: "Average (7)" });
    expect(within(dialog()).queryAllByRole("combobox", skill)).toHaveLength(0);
  });

  describe("removing a level", () => {
    const history = () => screen.getByRole("region", { name: "Level History" });
    const undoEntry = () => new Headers(writes.mock.calls.at(-1)?.[1]?.headers).get("Undo-Entry");

    /** Applies the level-up the dialog holds, closes it, then removes the level it added. */
    async function applyThenRemove(level: number, named: string) {
      await waitFor(() => expect(applyButton()).toHaveAttribute("aria-disabled", "false"));
      fireEvent.click(applyButton());
      await waitFor(() => expect(writes).toHaveBeenCalledTimes(1));
      fireEvent.click(await within(dialog()).findByRole("button", { name: "Done" }));
      fireEvent.click(
        await within(history()).findByRole("button", { name: `Edit level ${level}` }),
      );
      fireEvent.click(within(dialog()).getByRole("button", { name: `Remove level ${level}` }));
      fireEvent.click(within(dialog()).getByRole("button", { name: `Remove ${named}` }));
      await waitFor(() => expect(writes).toHaveBeenCalledTimes(2));
    }

    it("takes back the improvement and feature choice a level brought, as one undo entry", async () => {
      const base = warlock(3);
      const before = {
        ...base.definition,
        levels: [
          { class: WARLOCK },
          { class: WARLOCK },
          { class: WARLOCK, subclass: XPHB("Fiend Patron") },
        ],
        experience: 900,
      };
      renderSeeded({ ...base, definition: before }, { history: true });
      await open();
      fireEvent.click(within(dialog()).getByRole("button", { name: "Average (5)" }));
      await within(dialog()).findByRole("combobox", { name: "Level 4 choice" });
      choose("Level 4 choice", "Alert");
      choose("Pact Choice", "Pact of the Tome");
      await applyThenRemove(4, "level 4 (Warlock 4)");

      expect(sent()).toEqual(before);
      expect(undoEntry()).toBe("own");
      await waitFor(() =>
        expect(within(history()).queryByRole("rowheader", { name: "4" })).toBeNull(),
      );
      await waitFor(() =>
        expect(within(history()).getByRole("button", { name: "Edit level 3" })).toHaveFocus(),
      );
    });

    it("takes back the subclass a level chose and the options picked under it", async () => {
      const base = sorcerer(2);
      const before = {
        ...base.definition,
        levels: [{ class: KNIGHT_FIGHTER }, { class: KNIGHT_FIGHTER }],
      };
      renderSeeded({ ...base, definition: before }, { history: true });
      await open();
      choose("Fighter subclass", "Battle Master");
      await within(dialog()).findByRole("region", { name: "New Maneuver (Battle Master)" });
      fireEvent.click(within(dialog()).getByRole("button", { name: "Average (6)" }));
      for (const name of ["Parry", "Riposte", "Feint"]) {
        await pickSpell("Add a maneuver", name);
        await within(dialog()).findByRole("button", { name: `Remove ${name}` });
      }
      await applyThenRemove(3, "level 3 (Fighter 3)");

      expect(sent()).toEqual(before);
    });

    it("takes back the cantrip and spell a level picked, keeping one known before", async () => {
      const before = sorcerer(3);
      renderSeeded(before, { history: true });
      await open();
      fireEvent.click(within(dialog()).getByRole("button", { name: "Average (4)" }));
      await within(dialog()).findByRole("region", { name: "New cantrips" });
      await pickSpell("Add a cantrip", "Fire Bolt");
      await within(dialog()).findByRole("button", { name: "Remove Fire Bolt" });
      await pickSpell("Add a spell", "Misty Step");
      await within(dialog()).findByRole("button", { name: "Remove Misty Step" });
      await applyThenRemove(4, "level 4 (Sorcerer 4)");

      expect(sent()).toEqual(before.definition);
    });

    it("removes a middle level with every level after it, naming each, as one undo entry", async () => {
      const before = warlock(4);
      renderSeeded(before, { history: true });
      fireEvent.click(await within(history()).findByRole("button", { name: "Edit level 3" }));
      fireEvent.click(within(dialog()).getByRole("button", { name: "Remove level 3" }));
      expect(within(dialog()).getByRole("heading", { name: "Remove levels 3 to 4" })).toBeVisible();
      expect(
        within(dialog()).getByText(/Remove level 3 \(Warlock 3\) and level 4 \(Warlock 4\), with/),
      ).toBeVisible();
      fireEvent.click(within(dialog()).getByRole("button", { name: "Remove 2 levels" }));

      await waitFor(() => expect(writes).toHaveBeenCalledTimes(1));
      expect(sent().levels).toEqual([{ class: WARLOCK }, { class: WARLOCK }]);
      expect(undoEntry()).toBe("own");
      await waitFor(() =>
        expect(within(history()).getByRole("button", { name: "Edit level 2" })).toHaveFocus(),
      );
    });

    it("goes back to the Edit dialog from the confirmation, writing nothing", async () => {
      renderSeeded(warlock(3), { history: true });
      fireEvent.click(await within(history()).findByRole("button", { name: "Edit level 3" }));
      fireEvent.click(within(dialog()).getByRole("button", { name: "Remove level 3" }));
      fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));

      expect(within(dialog()).getByRole("heading", { name: "Edit level 3" })).toBeVisible();
      expect(within(dialog()).getByRole("button", { name: "Apply changes" })).toBeVisible();
      expect(writes).not.toHaveBeenCalled();
    });

    it("offers no removal to the first level", async () => {
      renderSeeded(warlock(2), { history: true });
      fireEvent.click(await within(history()).findByRole("button", { name: "Edit level 1" }));
      expect(within(dialog()).queryByRole("button", { name: /^Remove level/ })).toBeNull();
      expect(within(dialog()).getByRole("combobox", { name: "Starting class" })).toBeVisible();
    });
  });

  describe("changing a past level's choices", () => {
    const history = () => screen.getByRole("region", { name: "Level History" });
    const undoEntry = () => new Headers(writes.mock.calls.at(-1)?.[1]?.headers).get("Undo-Entry");
    const applyChanges = () => within(dialog()).getByRole("button", { name: "Apply changes" });
    const picked = (name: string, extra: object = {}) => ({
      ref: { name, source: "PHB" },
      prepared: false,
      origin: SORCERER,
      pickedAt: 4,
      ...extra,
    });

    /** Vex as a 2014 Sorcerer of five levels whose fourth picked Fire Bolt and Misty Step. */
    function sorcererOfFive(misty: object = {}): CharacterRecord {
      const base = sorcerer(5);
      return {
        ...base,
        definition: {
          ...base.definition,
          spells: [
            ...base.definition.spells,
            picked("Fire Bolt"),
            picked("Misty Step", misty),
            { ...picked("Fireball"), pickedAt: 5 },
          ],
        },
      };
    }

    async function reopen(level: number) {
      fireEvent.click(
        await within(history()).findByRole("button", { name: `Edit level ${level}` }),
      );
      await within(dialog()).findByRole("heading", { name: `Edit level ${level}` });
    }

    it("swaps a spell an earlier level picked, as one write and one undo entry", async () => {
      const character = sorcererOfFive();
      renderSeeded(character, { history: true });
      await reopen(4);
      const spells = await within(dialog()).findByRole("region", { name: "New spells" });
      await within(spells).findByRole("button", { name: "Remove Misty Step" });
      expect(within(dialog()).getByRole("region", { name: "New cantrips" })).toHaveTextContent(
        "Choose 1 — 1 selected",
      );

      fireEvent.click(within(spells).getByRole("button", { name: "Remove Misty Step" }));
      await waitFor(() => expect(applyChanges()).toHaveAttribute("aria-disabled", "true"));
      await pickSpell("Add a spell", "Burning Hands");
      await within(spells).findByRole("button", { name: "Remove Burning Hands" });
      await waitFor(() => expect(applyChanges()).toHaveAttribute("aria-disabled", "false"));
      fireEvent.click(applyChanges());

      await waitFor(() => expect(writes).toHaveBeenCalledTimes(1));
      expect(sent()).toEqual({
        ...character.definition,
        spells: [
          { ref: { name: "Shield", source: "PHB" }, prepared: false },
          picked("Fire Bolt"),
          { ...picked("Fireball"), pickedAt: 5 },
          picked("Burning Hands"),
        ],
      });
      expect(undoEntry()).toBe("own");
      await waitFor(() => expect(document.querySelector("dialog[open]")).toBeNull());
    });

    it("writes a new hit point gain with a changed pick, as one write and one undo entry", async () => {
      const character = sorcererOfFive();
      renderSeeded(character, { history: true });
      await reopen(4);
      fireEvent.click(await within(dialog()).findByRole("button", { name: "Remove Misty Step" }));
      await pickSpell("Add a spell", "Burning Hands");
      fireEvent.click(within(dialog()).getByRole("button", { name: "Roll (d6)" }));
      expect(within(dialog()).getByText("Rolled 5 on the d6")).toBeInTheDocument();
      await waitFor(() => expect(applyChanges()).toHaveAttribute("aria-disabled", "false"));
      fireEvent.click(applyChanges());

      await waitFor(() => expect(writes).toHaveBeenCalledTimes(1));
      expect(sent().levels[3]).toEqual({ class: SORCERER, rolled: 5 });
      expect(sent().spells).toContainEqual(picked("Burning Hands"));
      expect(sent().spells).not.toContainEqual(picked("Misty Step"));
      expect(undoEntry()).toBe("own");
    });

    it("refuses to drop a prepared spell, naming it, and writes nothing on Cancel", async () => {
      renderSeeded(sorcererOfFive({ prepared: true }), { history: true });
      await reopen(4);
      fireEvent.click(await within(dialog()).findByRole("button", { name: "Remove Misty Step" }));
      await pickSpell("Add a spell", "Burning Hands");

      expect(
        await within(dialog()).findByText("Misty Step is prepared; unprepare it to drop the pick."),
      ).toBeVisible();
      expect(applyChanges()).toHaveAttribute("aria-disabled", "true");
      fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));
      expect(writes).not.toHaveBeenCalled();
    });

    it("asks a level whose spell the spell list swapped only for the picks it still holds", async () => {
      const character = sorcererOfFive();
      const spells = character.definition.spells.map((spell) =>
        "name" in spell.ref && spell.ref.name === "Misty Step"
          ? { ref: { name: "Burning Hands", source: "PHB" }, prepared: false, origin: SORCERER }
          : spell,
      );
      renderSeeded(
        { ...character, definition: { ...character.definition, spells } },
        { history: true },
      );
      await reopen(4);
      expect(within(dialog()).queryByRole("region", { name: "New spells" })).toBeNull();
      fireEvent.click(await within(dialog()).findByRole("button", { name: "Remove Fire Bolt" }));
      await pickSpell("Add a cantrip", "Light");
      await within(dialog()).findByRole("button", { name: "Remove Light" });
      await waitFor(() => expect(applyChanges()).toHaveAttribute("aria-disabled", "false"));
      fireEvent.click(applyChanges());

      await waitFor(() => expect(writes).toHaveBeenCalledTimes(1));
      expect(sent().spells.map((spell) => spell.ref)).toEqual(
        ["Shield", "Burning Hands", "Fireball", "Light"].map((name) => ({ name, source: "PHB" })),
      );
    });

    it("asks a reopened level whose subclass changes for the whole of the new subclass's offer", async () => {
      const base = sorcerer(3);
      renderSeeded(
        {
          ...base,
          definition: {
            ...base.definition,
            spells: [],
            levels: [
              { class: KNIGHT_FIGHTER },
              { class: KNIGHT_FIGHTER },
              { class: KNIGHT_FIGHTER, subclass: { name: "Champion", source: "PHB" } },
            ],
          },
        },
        { history: true },
      );
      await reopen(3);
      choose("Fighter subclass", "Lorekeeper");
      const picks = await within(dialog()).findByRole("region", {
        name: "Cantrips from Lorekeeper",
      });
      expect(picks).toHaveTextContent("Choose 2 — 0 selected");
      expect(applyChanges()).toHaveAttribute("aria-disabled", "true");

      await pickSpell("Add a cantrip", "Fire Bolt");
      await waitFor(() => expect(picks).toHaveTextContent("Choose 2 — 1 selected"));
      await pickSpell("Add a cantrip", "Prestidigitation");
      await waitFor(() => expect(applyChanges()).toHaveAttribute("aria-disabled", "false"));
      fireEvent.click(applyChanges());

      await waitFor(() => expect(writes).toHaveBeenCalledTimes(1));
      expect(sent().levels[2]).toEqual({
        class: KNIGHT_FIGHTER,
        subclass: { name: "Lorekeeper", source: "PHB" },
      });
      expect(sent().spells).toEqual(
        ["Fire Bolt", "Prestidigitation"].map((name) => ({
          ...picked(name),
          origin: KNIGHT_FIGHTER,
          pickedAt: 3,
        })),
      );
    });

    it("notes a multiclass prerequisite left unmet without refusing, past an option whose row is gone", async () => {
      const base = sorcererOfFive();
      renderSeeded(
        {
          ...base,
          definition: {
            ...base.definition,
            levels: [...base.definition.levels, { class: KNIGHT_FIGHTER }],
            optionalFeatures: [
              {
                ref: { name: "Retired Option", source: "PHB" },
                featureType: "EI",
                grantedBy: { kind: "class", ref: SORCERER },
                level: 5,
              },
            ],
          },
        },
        { history: true },
      );
      await reopen(4);
      fireEvent.click(await within(dialog()).findByRole("button", { name: "Remove Misty Step" }));
      await pickSpell("Add a spell", "Burning Hands");
      const note = "Multiclassing in or out of Fighter needs Strength 13.";
      expect(await within(dialog()).findByText(note)).toBeVisible();
      await waitFor(() => expect(applyChanges()).toHaveAttribute("aria-disabled", "false"));
      fireEvent.click(applyChanges());

      await waitFor(() => expect(writes).toHaveBeenCalledTimes(1));
      expect(sent().departures).toEqual([{ field: "levels.5.class", note }]);
    });

    it("offers Reload where the character changed since the dialog opened, and writes on the fresh read", async () => {
      renderSeeded(sorcererOfFive(), { history: true });
      await reopen(4);
      editElsewhere({ experience: 9000 });
      fireEvent.click(await within(dialog()).findByRole("button", { name: "Remove Misty Step" }));
      await pickSpell("Add a spell", "Burning Hands");
      await waitFor(() => expect(applyChanges()).toHaveAttribute("aria-disabled", "false"));
      fireEvent.click(applyChanges());
      fireEvent.click(await within(dialog()).findByRole("button", { name: "Reload" }));
      await waitFor(() =>
        expect(within(dialog()).queryByRole("button", { name: "Reload" })).toBeNull(),
      );

      fireEvent.click(await within(dialog()).findByRole("button", { name: "Remove Misty Step" }));
      await pickSpell("Add a spell", "Burning Hands");
      await waitFor(() => expect(applyChanges()).toHaveAttribute("aria-disabled", "false"));
      fireEvent.click(applyChanges());
      await waitFor(() => expect(writes).toHaveBeenCalledTimes(2));
      expect(sent().experience).toBe(9000);
      expect(sent().spells).toContainEqual(picked("Burning Hands"));
    });

    it("changes a subclass feature's choice an earlier level made, refusing a subclass change a later level builds on", async () => {
      const gift = {
        className: "Warlock",
        classSource: "XPHB",
        subclass: { shortName: "Archfey", source: "XPHB" },
        ...XPHB("Fey Gift"),
        level: 3,
      };
      const character = warlock(4, {
        levels: [
          { class: WARLOCK },
          { class: WARLOCK },
          { class: WARLOCK, subclass: XPHB("Archfey Patron") },
          { class: WARLOCK },
        ],
        featureChoices: [{ feature: gift, options: [XPHB("Misty Escape")] }],
      });
      renderSeeded(character, { history: true });
      await reopen(3);
      expect(await within(dialog()).findByRole("combobox", { name: "Fey Gift" })).toHaveTextContent(
        "Misty Escape",
      );

      choose("Warlock subclass", "Fiend Patron");
      expect(
        await within(dialog()).findByText(
          "Level 4 builds on Archfey Patron; remove it to change the subclass.",
        ),
      ).toBeVisible();
      expect(applyChanges()).toHaveAttribute("aria-disabled", "true");

      choose("Warlock subclass", "Archfey Patron");
      choose("Fey Gift", "Beguiling Defenses");
      await waitFor(() => expect(applyChanges()).toHaveAttribute("aria-disabled", "false"));
      fireEvent.click(applyChanges());

      await waitFor(() => expect(writes).toHaveBeenCalledTimes(1));
      expect(sent()).toEqual({
        ...character.definition,
        featureChoices: [{ feature: gift, options: [XPHB("Beguiling Defenses")] }],
      });
      expect(undoEntry()).toBe("own");
    });

    it("re-offers a subclass's spell picks as its own, and holds Apply until one changes", async () => {
      const lore = (name: string) => ({ ...picked(name), origin: KNIGHT_FIGHTER, pickedAt: 3 });
      const base = sorcerer(4);
      renderSeeded(
        {
          ...base,
          definition: {
            ...base.definition,
            levels: [
              { class: KNIGHT_FIGHTER },
              { class: KNIGHT_FIGHTER },
              { class: KNIGHT_FIGHTER, subclass: { name: "Lorekeeper", source: "PHB" } },
              { class: KNIGHT_FIGHTER },
            ],
            spells: [lore("Fire Bolt"), lore("Prestidigitation")],
          },
        },
        { history: true },
      );
      await reopen(3);

      const picks = await within(dialog()).findByRole("region", {
        name: "Cantrips from Lorekeeper",
      });
      await waitFor(() => expect(picks).toHaveTextContent("Choose 2 — 2 selected"));
      expect(within(dialog()).queryByRole("region", { name: "New cantrips" })).toBeNull();
      expect(applyChanges()).toHaveAttribute("aria-disabled", "true");
    });

    it("re-offers a cantrip a subclass's cantrip-or-spell pick took as one of those picks", async () => {
      const sung = (name: string) => ({ ...picked(name), origin: KNIGHT_FIGHTER, pickedAt: 3 });
      const base = sorcerer(4);
      renderSeeded(
        {
          ...base,
          definition: {
            ...base.definition,
            levels: [
              { class: KNIGHT_FIGHTER },
              { class: KNIGHT_FIGHTER },
              { class: KNIGHT_FIGHTER, subclass: { name: "Loresinger", source: "PHB" } },
              { class: KNIGHT_FIGHTER },
            ],
            spells: [sung("Prestidigitation"), sung("Magic Missile")],
          },
        },
        { history: true },
      );
      await reopen(3);

      const picks = await within(dialog()).findByRole("region", {
        name: "Spells from Loresinger",
      });
      await waitFor(() => expect(picks).toHaveTextContent("Choose 2 — 2 selected"));
      expect(within(dialog()).queryByRole("region", { name: "New cantrips" })).toBeNull();
      expect(within(picks).getByRole("button", { name: "Remove Prestidigitation" })).toBeVisible();
    });

    it("changes the starting class, swapping what each grants outright, as one undo entry", async () => {
      const base = warlock(1);
      const { proficiencies } = base.definition;
      renderSeeded(
        warlock(1, {
          proficiencies: {
            ...proficiencies,
            savingThrows: ["wis", "cha"],
            armor: ["Light", "Shield"],
          },
        }),
        { history: true },
      );
      await reopen(1);
      fireEvent.click(within(dialog()).getByRole("combobox", { name: "Starting class" }));
      fireEvent.click(await within(dialog()).findByRole("option", { name: "Rogue" }));
      await waitFor(() => expect(applyChanges()).toHaveAttribute("aria-disabled", "false"));
      fireEvent.click(applyChanges());

      await waitFor(() => expect(writes).toHaveBeenCalledTimes(1));
      expect(sent().levels).toEqual([{ class: ROGUE }]);
      expect(sent().proficiencies).toMatchObject({
        savingThrows: ["dex", "int"],
        armor: ["Light", "Shield"],
        tools: [{ name: "Thieves' Tools", level: "proficient" }],
      });
      expect(undoEntry()).toBe("own");
    });

    it("asks a new starting class for its picks and takes back the old one's, as one write", async () => {
      const base = warlock(1);
      renderSeeded(
        warlock(1, {
          proficiencies: {
            ...base.definition.proficiencies,
            skills: [{ ref: XPHB("Acrobatics"), level: "proficient" }],
          },
        }),
        { history: true },
      );
      await reopen(1);
      fireEvent.click(within(dialog()).getByRole("combobox", { name: "Starting class" }));
      fireEvent.click(await within(dialog()).findByRole("option", { name: "Bard" }));

      const skills = await within(dialog()).findByRole("group", { name: "Skills from Bard" });
      await waitFor(() => expect(skills).toHaveTextContent("Choose 1 — 0 selected"));
      const instruments = within(dialog()).getByRole("group", { name: "Tools from Bard" });
      expect(applyChanges()).toHaveAttribute("aria-disabled", "true");

      fireEvent.click(within(skills).getByRole("checkbox", { name: "Stealth" }));
      fireEvent.click(within(instruments).getByRole("checkbox", { name: "Lute" }));
      await waitFor(() => expect(applyChanges()).toHaveAttribute("aria-disabled", "false"));
      fireEvent.click(applyChanges());

      await waitFor(() => expect(writes).toHaveBeenCalledTimes(1));
      expect(sent().levels).toEqual([{ class: BARD }]);
      expect(sent().proficiencies.skills).toEqual([{ ref: XPHB("Stealth"), level: "proficient" }]);
      expect(sent().proficiencies.tools).toEqual([{ name: "Lute", level: "proficient" }]);
      expect(undoEntry()).toBe("own");
    });

    it("names the new starting class's die in the first level's hit points", async () => {
      renderSeeded(warlock(1), { history: true });
      await reopen(1);
      fireEvent.click(within(dialog()).getByRole("combobox", { name: "Starting class" }));
      fireEvent.click(await within(dialog()).findByRole("option", { name: "Paladin" }));

      expect(
        await within(dialog()).findByText("Highest face of the d10; a roll cannot change it."),
      ).toBeVisible();
    });

    it("keeps what a later class still grants when the starting class changes", async () => {
      const base = warlock(2);
      renderSeeded(
        warlock(2, {
          levels: [{ class: WARLOCK }, { class: PALADIN }],
          proficiencies: { ...base.definition.proficiencies, weapons: ["Simple", "Martial"] },
        }),
        { history: true },
      );
      await reopen(1);
      fireEvent.click(within(dialog()).getByRole("combobox", { name: "Starting class" }));
      fireEvent.click(await within(dialog()).findByRole("option", { name: "Rogue" }));
      await waitFor(() => expect(applyChanges()).toHaveAttribute("aria-disabled", "false"));
      fireEvent.click(applyChanges());

      await waitFor(() => expect(writes).toHaveBeenCalledTimes(1));
      expect(sent().levels).toEqual([{ class: ROGUE }, { class: PALADIN }]);
      expect(sent().proficiencies.weapons).toEqual(["Simple", "Martial"]);
    });

    it("keeps what the race and the background still grant when the starting class changes", async () => {
      const base = warlock(1);
      renderSeeded(
        warlock(1, {
          proficiencies: {
            ...base.definition.proficiencies,
            weapons: ["Simple", "Martial"],
            armor: ["Light", "Medium"],
          },
        }),
        { history: true },
      );
      await reopen(1);
      fireEvent.click(within(dialog()).getByRole("combobox", { name: "Starting class" }));
      fireEvent.click(await within(dialog()).findByRole("option", { name: "Rogue" }));
      await waitFor(() => expect(applyChanges()).toHaveAttribute("aria-disabled", "false"));
      fireEvent.click(applyChanges());

      await waitFor(() => expect(writes).toHaveBeenCalledTimes(1));
      expect(sent().proficiencies.weapons).toEqual(["Simple"]);
      expect(sent().proficiencies.armor).toEqual(["Light", "Medium"]);
    });

    it("refuses a new starting class while a later level takes the old one", async () => {
      renderSeeded(warlock(2), { history: true });
      await reopen(1);
      fireEvent.click(within(dialog()).getByRole("combobox", { name: "Starting class" }));
      fireEvent.click(await within(dialog()).findByRole("option", { name: "Rogue" }));

      expect(
        await within(dialog()).findByText(
          "Level 2 takes Warlock or Rogue; remove it to change the starting class.",
        ),
      ).toBeVisible();
      expect(applyChanges()).toHaveAttribute("aria-disabled", "true");
    });

    describe("a level past the first takes another class", () => {
      const classField = () => within(dialog()).getByRole("combobox", { name: "Class" });

      it("asks the new class's picks and starts the gain over, as one write and one undo entry", async () => {
        const vex = warlock(3);
        renderSeeded(
          warlock(3, {
            levels: [{ class: WARLOCK }, { class: WARLOCK, rolled: 6 }, { class: WARLOCK }],
            departures: vex.definition.departures,
          }),
          { history: true },
        );
        await reopen(2);
        fireEvent.click(classField());
        fireEvent.click(await within(dialog()).findByRole("option", { name: "Rogue" }));

        const skills = await within(dialog()).findByRole("group", { name: "Skills from Rogue" });
        expect(within(dialog()).getByRole("button", { name: "Average (5)" })).toHaveAttribute(
          "aria-pressed",
          "true",
        );
        await waitFor(() => expect(skills).toHaveTextContent("Choose 1 — 0 selected"));
        expect(applyChanges()).toHaveAttribute("aria-disabled", "true");

        fireEvent.click(within(skills).getByRole("checkbox", { name: "Stealth" }));
        await waitFor(() => expect(applyChanges()).toHaveAttribute("aria-disabled", "false"));
        fireEvent.click(applyChanges());

        await waitFor(() => expect(writes).toHaveBeenCalledTimes(1));
        expect(sent().levels).toEqual([{ class: WARLOCK }, { class: ROGUE }, { class: WARLOCK }]);
        expect(sent().proficiencies).toMatchObject({
          skills: [{ ref: XPHB("Stealth"), level: "proficient" }],
          armor: ["Light"],
          tools: [{ name: "Thieves' Tools", level: "proficient" }],
        });
        expect(undoEntry()).toBe("own");
      });

      it("takes back the proficiencies of a class whose only level goes, keeping what the starting class grants", async () => {
        const vex = warlock(2);
        renderSeeded(
          warlock(2, {
            levels: [{ class: WARLOCK }, { class: ROGUE }],
            proficiencies: {
              ...vex.definition.proficiencies,
              skills: [{ ref: XPHB("Acrobatics"), level: "proficient" }],
              armor: ["Light"],
              tools: [{ name: "Thieves' Tools", level: "proficient" }],
            },
          }),
          { history: true },
        );
        await reopen(2);
        fireEvent.click(classField());
        fireEvent.click(await within(dialog()).findByRole("option", { name: "Warlock" }));
        await waitFor(() => expect(applyChanges()).toHaveAttribute("aria-disabled", "false"));
        fireEvent.click(applyChanges());

        await waitFor(() => expect(writes).toHaveBeenCalledTimes(1));
        expect(sent().levels).toEqual([{ class: WARLOCK }, { class: WARLOCK }]);
        expect(sent().proficiencies).toMatchObject({ skills: [], armor: ["Light"], tools: [] });
      });

      it("keeps what a homebrew race grants when the class that also gave it goes", async () => {
        ROWS["/api/homebrew/races"] = [
          {
            id: "hb_1",
            name: "Stoneborn",
            edition: "one",
            json: {
              name: "Stoneborn",
              source: "Homebrew",
              skillProficiencies: [{ stealth: true }],
              toolProficiencies: [{ "thieves' tools": true }],
            },
            createdAt: "2026-01-01T00:00:00.000Z",
          },
        ];
        const vex = warlock(2);
        renderSeeded(
          warlock(2, {
            race: { homebrewId: "hb_1" },
            subrace: undefined,
            levels: [{ class: WARLOCK }, { class: ROGUE }],
            proficiencies: {
              ...vex.definition.proficiencies,
              skills: [{ ref: XPHB("Stealth"), level: "proficient" }],
              armor: ["Light"],
              tools: [{ name: "Thieves' Tools", level: "proficient" }],
            },
          }),
          { history: true },
        );
        await reopen(2);
        fireEvent.click(classField());
        fireEvent.click(await within(dialog()).findByRole("option", { name: "Warlock" }));
        await waitFor(() => expect(applyChanges()).toHaveAttribute("aria-disabled", "false"));
        fireEvent.click(applyChanges());

        await waitFor(() => expect(writes).toHaveBeenCalledTimes(1));
        expect(sent().proficiencies).toMatchObject({
          skills: [{ ref: XPHB("Stealth"), level: "proficient" }],
          tools: [{ name: "Thieves' Tools", level: "proficient" }],
        });
      });

      it("stops loading and says so when the homebrew races will not load", async () => {
        renderSeeded(
          warlock(2, {
            race: { homebrewId: "hb_1" },
            subrace: undefined,
            levels: [{ class: WARLOCK }, { class: ROGUE }],
          }),
          { history: true },
        );
        const stubbed = globalThis.fetch;
        vi.stubGlobal("fetch", async (url: RequestInfo | URL, init?: RequestInit) =>
          String(url) === "/api/homebrew/races"
            ? new Response(JSON.stringify({ error: "offline" }), {
                status: 500,
              })
            : stubbed(url, init),
        );
        await reopen(2);
        fireEvent.click(classField());
        fireEvent.click(await within(dialog()).findByRole("option", { name: "Warlock" }));
        expect(
          await within(dialog()).findByText(/Couldn't read what the starting classes/),
        ).toBeVisible();
      });

      it("judges the new die and notes an unmet prerequisite without refusing", async () => {
        renderSeeded(warlock(2), { history: true });
        await reopen(2);
        fireEvent.click(classField());
        fireEvent.click(await within(dialog()).findByRole("option", { name: "Paladin" }));
        fireEvent.change(
          await within(dialog()).findByRole("spinbutton", { name: "Level 2 typed gain" }),
          { target: { value: "9" } },
        );
        expect(
          await within(dialog()).findByText(/Paladin needs Strength 13 and Charisma 13/),
        ).toBeVisible();
        await waitFor(() => expect(applyChanges()).toHaveAttribute("aria-disabled", "false"));
        fireEvent.click(applyChanges());

        await waitFor(() => expect(writes).toHaveBeenCalledTimes(1));
        expect(sent().levels).toEqual([
          { class: WARLOCK },
          { class: PALADIN, rolled: 9, typed: true },
        ]);
        expect(sent().departures).toEqual([
          {
            field: "levels.1.class",
            note: "Multiclassing in or out of Paladin needs Strength 13 and Charisma 13.",
          },
        ]);
      });

      it("keeps the stored level when the class goes back to the one it held", async () => {
        renderSeeded(warlock(2, { levels: [{ class: WARLOCK }, { class: WARLOCK, rolled: 6 }] }), {
          history: true,
        });
        await reopen(2);
        fireEvent.click(classField());
        fireEvent.click(await within(dialog()).findByRole("option", { name: "Rogue" }));
        await within(dialog()).findByRole("group", { name: "Skills from Rogue" });
        fireEvent.click(classField());
        fireEvent.click(await within(dialog()).findByRole("option", { name: "Warlock" }));

        expect(within(dialog()).queryByRole("group", { name: /Skills from/ })).toBeNull();
        expect(
          await within(dialog()).findByRole("button", { name: "Reroll (d8)" }),
        ).toHaveAttribute("aria-pressed", "true");
      });

      it("refuses a new class while a later level in the old class holds a subclass, naming it", async () => {
        renderSeeded(
          warlock(3, {
            levels: [
              { class: WARLOCK },
              { class: WARLOCK },
              { class: WARLOCK, subclass: XPHB("Fiend Patron") },
            ],
          }),
          { history: true },
        );
        await reopen(2);
        fireEvent.click(classField());
        fireEvent.click(await within(dialog()).findByRole("option", { name: "Rogue" }));

        expect(
          await within(dialog()).findByText(
            "Level 3 takes Warlock and holds a subclass; remove it to change level 2's class.",
          ),
        ).toBeVisible();
        expect(applyChanges()).toHaveAttribute("aria-disabled", "true");
      });
    });
  });
});
