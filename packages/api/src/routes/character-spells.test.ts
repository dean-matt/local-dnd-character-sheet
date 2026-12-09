import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CharacterSpells, HomebrewSpellInput } from "@dnd/catalog";
import {
  type CharacterDefinition,
  characterDefinitionSchema,
  defaultCharacterState,
} from "@dnd/character";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { insertCharacter, updateCharacterState } from "../db/queries/characters.ts";
import { type ItemFixtureRow, publishSpellLists } from "../db/queries/contentFixture.ts";
import { insertHomebrewSpell, updateHomebrewSpell } from "../db/queries/homebrew.ts";
import {
  deleteHomebrewFeatureEffect,
  insertHomebrewFeatureEffect,
} from "../db/queries/homebrew-feature-effects.ts";
import { openTestDatabases } from "../db/testDatabases.ts";
import { characterSpellsRoutes } from "./character-spells.ts";

const WIZARD = { name: "Wizard", source: "PHB" };
const SHIELD_REF = { name: "Shield", source: "PHB" };

type PickGrantor = NonNullable<CharacterDefinition["spells"][number]["pickedFor"]>;

const SHIELD = {
  name: "Shield",
  source: "PHB",
  level: 1,
  school: "A",
  time: [{ number: 1, unit: "reaction", condition: "which you take when you are hit" }],
  range: { type: "point", distance: { type: "self" } },
  components: { v: true, s: true },
  duration: [{ type: "timed", duration: { type: "round", amount: 1 } }],
  entries: ["An invisible barrier of magical force appears."],
  entriesHigherLevel: [
    { type: "entries", name: "At Higher Levels", entries: ["It lasts {@b longer}."] },
  ],
};

const withSpells = (spells: object[], inventory: object[] = []): CharacterDefinition =>
  characterDefinitionSchema.parse({
    name: "Vex",
    edition: "classic",
    levels: [{ class: WIZARD }],
    race: { name: "Elf", source: "PHB" },
    background: { name: "Sage", source: "PHB" },
    abilityScores: { str: 8, dex: 14, con: 12, int: 16, wis: 10, cha: 10 },
    proficiencies: {
      savingThrows: [],
      skills: [],
      armor: [],
      weapons: [],
      tools: [],
      languages: [],
    },
    inventory,
    spells,
  });

const healingRow = (name: string, level: number, text: string, scale?: string) => ({
  name,
  source: "PHB",
  edition: "classic",
  level,
  school: "V",
  concentration: 0 as const,
  ritual: 0 as const,
  json: JSON.stringify({
    name,
    source: "PHB",
    level,
    school: "V",
    miscTags: ["HL"],
    entries: [text],
    ...(scale && {
      entriesHigherLevel: [{ type: "entries", entries: [`Heals {@scaledice ${scale}} more.`] }],
    }),
  }),
});

const item = (name: string, attachedSpells: unknown, requiresAttunement: 0 | 1 = 0) => ({
  name,
  source: "DMG",
  edition: "classic",
  kind: "item",
  type: null,
  rarity: "rare",
  requires_attunement: requiresAttunement,
  json: JSON.stringify({ name, source: "DMG", attachedSpells }),
});

const wand = (name: string, attachedSpells: unknown, charges?: number, upcast?: string) => ({
  ...item(name, attachedSpells),
  json: JSON.stringify({
    name,
    source: "DMG",
    attachedSpells,
    ...(charges && { charges, recharge: "dawn" }),
    entries: [
      "While holding it, you can cast a spell from it (save {@dc 15}).",
      ...(upcast ? [upcast] : []),
    ],
  }),
});

const ITEMS: ItemFixtureRow[] = [
  item("Ring of Shielding", { will: ["shield"] }),
  wand("Wand of Warding", { charges: { "2": ["shield|PHB#3"] } }, 7),
  wand("Cape of Warding", { daily: { "1": ["shield|PHB"] } }),
  wand("Rod of Warding", { charges: { "1": ["shield|PHB"] } }),
  wand(
    "Wand of Raising",
    { charges: { "1": ["shield|PHB"] } },
    7,
    "You can expend no more than 3 charges. You can increase the spell's level by 1 for each additional charge you expend.",
  ),
  wand(
    "Wand of Mounting",
    { charges: { "1": ["shield|PHB#8"] } },
    7,
    "You can increase the spell slot level by one for each additional charge.",
  ),
  item("Cloak of Shade", ["darkness|PHB"]),
  item("Ring of Warding", ["shield|PHB"]),
  item("Staff of Seeing", ["Detect Magic|PHB", "no such spell"], 1),
  {
    ...item("Mace of Judgment", undefined),
    json: JSON.stringify({
      name: "Mace of Judgment",
      source: "DMG",
      attachedSpellsByDeityAlignment: { "Lawful Good": ["shield|PHB"], NE: ["detect magic|PHB"] },
    }),
  },
  {
    ...item("Blade of Faith", undefined),
    json: JSON.stringify({
      name: "Blade of Faith",
      source: "DMG",
      attachedSpells: ["shield|PHB"],
      attachedSpellsByDeityAlignment: { LG: ["shield|PHB", "detect magic|PHB"] },
    }),
  },
];

const DEITIES = [
  { kind: "deity", name: "Moradin", source: "PHB", qualifier: "Dwarven", alignment: ["L", "G"] },
  {
    kind: "deity",
    name: "Bane",
    source: "PHB",
    qualifier: "Forgotten Realms",
    alignment: ["L", "E"],
  },
].map(({ alignment, ...key }) => ({
  ...key,
  edition: null,
  json: JSON.stringify({ name: key.name, source: key.source, alignment }),
}));

const MONK = { name: "Monk", source: "PHB" };
const MONK_ONE = { name: "Monk", source: "XPHB" };
const SHADOW = { name: "Way of Shadow", source: "PHB" };
const WARRIOR_OF_SHADOW = { name: "Warrior of Shadow", source: "XPHB" };
const SUN_SOUL = { name: "Way of the Sun Soul", source: "XGE" };
const DRUID = { name: "Druid", source: "PHB" };
const LAND = { name: "Circle of the Land", source: "PHB" };
const SORCERER = { name: "Sorcerer", source: "PHB" };
const LUNAR = { name: "Lunar Sorcery", source: "DSotDQ" };
const TIEFLING = { name: "Tiefling", source: "PHB" };
const GLOOM_TOUCHED = { name: "Gloom Touched", source: "PHB" };
const ASMODEUS = { name: "Asmodeus", source: "MTF" };
const HAUNTED_ONE = { name: "Haunted One", source: "CoS" };
const MIST_STANCE = { name: "Mist Stance", source: "PHB" };
const DROW = { name: "Drow", source: "PHB" };
const HEXBLOOD = { name: "Hexblood", source: "VRGR" };
const GENASI = { name: "Genasi", source: "EEPC" };
const EARTH = { name: "Earth", source: "EEPC" };
const MPMM_GENASI = { name: "Genasi", source: "MPMM" };
const MPMM_EARTH = { name: "Earth", source: "MPMM" };
const OMEN = { name: "Sign of Ill Omen", source: "PHB" };
const NIGHT_GIFT = { name: "Night Gift", source: "PHB" };
const EACH_REST = { name: "Rest Gift", source: "PHB" };

/** A spell row carrying only what the sheet's facts read. */
const spellRow = (name: string, source: string, level: number) => ({
  name,
  source,
  edition: source === "XPHB" ? "one" : "classic",
  level,
  school: "I",
  concentration: 0 as const,
  ritual: 0 as const,
  json: JSON.stringify({ name, source, level, school: "I" }),
});

const SUBCLASSES = [
  {
    ...SHADOW,
    short_name: "Shadow",
    class: MONK,
    additionalSpells: [
      {
        known: { 3: ["minor illusion#c"] },
        innate: {
          3: { resource: { 2: ["darkness", "darkvision", "pass without trace", "silence"] } },
        },
        resourceName: "Ki",
        ability: "wis",
      },
    ],
  },
  {
    ...WARRIOR_OF_SHADOW,
    short_name: "Shadow",
    class: MONK_ONE,
    additionalSpells: [
      {
        known: { 3: ["minor illusion|xphb#c"] },
        innate: { 3: { resource: { 1: ["darkness|xphb"] } } },
        resourceName: "Focus Point",
        ability: "wis",
      },
    ],
  },
  {
    ...SUN_SOUL,
    short_name: "Sun Soul",
    class: MONK,
    additionalSpells: [
      { innate: { 6: { resource: { 2: ["burning hands"] } } }, resourceName: "Ki", ability: "wis" },
    ],
  },
  {
    ...LAND,
    short_name: "Land",
    class: DRUID,
    additionalSpells: [
      { name: "Arctic", prepared: { 3: ["darkvision"] } },
      { name: "Coast", innate: { 3: { resource: { 1: ["silence"] } } }, resourceName: "Tide" },
    ],
  },
];

/** The rows the build writes for `SUBCLASSES`' grants, each arriving at its key's level. */
const SUBCLASS_GRANTS = [
  [SHADOW, MONK, "Minor Illusion", "PHB", 3],
  [SHADOW, MONK, "Darkness", "PHB", 3],
  [SHADOW, MONK, "Darkvision", "PHB", 3],
  [SHADOW, MONK, "Pass without Trace", "PHB", 3],
  [SHADOW, MONK, "Silence", "PHB", 3],
  [WARRIOR_OF_SHADOW, MONK_ONE, "Minor Illusion", "XPHB", 3],
  [WARRIOR_OF_SHADOW, MONK_ONE, "Darkness", "XPHB", 3],
  [SUN_SOUL, MONK, "Burning Hands", "PHB", 6],
] as const;

describe("characterSpellsRoutes", () => {
  let dataDir: string;
  let opened: ReturnType<typeof openTestDatabases>;
  let routes: ReturnType<typeof characterSpellsRoutes>;

  const store = (definition: CharacterDefinition) =>
    insertCharacter(opened.charactersDb, { id: "1", definition });

  const spells = async (): Promise<CharacterSpells["spells"]> => {
    const res = await routes.request("/characters/1/spells");
    expect(res.status).toBe(200);
    return (await res.json()).spells;
  };

  beforeAll(() => {
    dataDir = mkdtempSync(join(tmpdir(), "character-spells-"));
    publishSpellLists(dataDir, {
      spells: [
        {
          name: "Shield",
          source: "PHB",
          edition: "classic",
          level: 1,
          school: "A",
          concentration: 0,
          ritual: 0,
          json: JSON.stringify(SHIELD),
        },
        {
          name: "Detect Magic",
          source: "PHB",
          edition: "classic",
          level: 1,
          school: "D",
          concentration: 1,
          ritual: 1,
          json: JSON.stringify({
            name: "Detect Magic",
            source: "PHB",
            level: 1,
            school: "D",
            time: [{ number: 1, unit: "action" }],
            range: "not a range",
            damageInflict: "not a list",
            duration: [{ type: "timed", duration: { type: "minute", amount: 10 } }],
          }),
        },
        {
          name: "Fire Bolt",
          source: "PHB",
          edition: "classic",
          level: 0,
          school: "V",
          concentration: 0,
          ritual: 0,
          json: JSON.stringify({
            name: "Fire Bolt",
            source: "PHB",
            level: 0,
            school: "V",
            damageInflict: ["fire"],
            spellAttack: ["R"],
            scalingLevelDice: {
              label: "fire damage",
              scaling: { "1": "1d10", "5": "2d10", "11": "3d10", "17": "4d10" },
            },
            entries: [
              "A target takes {@damage 1d10} fire damage.",
              { type: "entries", entries: ["It rises to {@damage 2d10} at 5th level."] },
            ],
          }),
        },
        {
          name: "Eldritch Blast",
          source: "PHB",
          edition: "classic",
          level: 0,
          school: "E",
          concentration: 0,
          ritual: 0,
          json: JSON.stringify({
            name: "Eldritch Blast",
            source: "PHB",
            level: 0,
            school: "E",
            entries: [
              "It deals {@damage 1d10} force damage.",
              "It makes two beams at 5th level, three beams at 11th level, and four beams at 17th level. Aim the beams at the same target or at different ones.",
            ],
          }),
        },
        {
          name: "Fireball",
          source: "PHB",
          edition: "classic",
          level: 3,
          school: "V",
          concentration: 0,
          ritual: 0,
          json: JSON.stringify({
            name: "Fireball",
            source: "PHB",
            level: 3,
            school: "V",
            damageInflict: ["fire"],
            savingThrow: ["dexterity", "not an ability"],
            entries: ["It takes {@damage 8d6} fire damage."],
            entriesHigherLevel: [
              { type: "entries", entries: ["Damage rises by {@scaledamage 8d6|3-9|1d6}."] },
            ],
          }),
        },
        healingRow(
          "Cure Wounds",
          1,
          "{@dice 1d8} + your spellcasting ability modifier",
          "1d8|1-9|1d8",
        ),
        healingRow(
          "Prayer of Healing",
          2,
          "{@dice 2d8} + your spellcasting ability modifier",
          "2d8|2-9|1d8",
        ),
        healingRow("Aura of Vitality", 3, "regain {@dice 2d6} hit points"),
        spellRow("Minor Illusion", "PHB", 0),
        spellRow("Darkness", "PHB", 2),
        spellRow("Darkvision", "PHB", 2),
        spellRow("Pass without Trace", "PHB", 2),
        spellRow("Silence", "PHB", 2),
        spellRow("Burning Hands", "PHB", 1),
        spellRow("Sacred Flame", "PHB", 0),
        spellRow("Arcane Lock", "PHB", 2),
        spellRow("Minor Illusion", "XPHB", 0),
        spellRow("Darkness", "XPHB", 2),
      ],
      items: ITEMS,
      lookups: DEITIES,
      races: [
        {
          ...DROW,
          edition: "classic",
          json: JSON.stringify({
            ...DROW,
            additionalSpells: [
              { innate: { 3: { daily: { 1: ["shield"] } }, 5: { daily: { 1: ["darkness"] } } } },
            ],
          }),
        },
      ],
      optionalFeatures: [
        {
          ...OMEN,
          edition: "classic",
          uses: 1,
          uses_reset: "long",
          json: JSON.stringify({
            ...OMEN,
            additionalSpells: [{ innate: { _: { daily: { "1e": ["shield"] } } } }],
          }),
        },
      ],
      feats: [
        {
          ...NIGHT_GIFT,
          edition: "classic",
          json: JSON.stringify({
            ...NIGHT_GIFT,
            additionalSpells: [{ innate: { _: { daily: { 1: ["shield"] } } } }],
          }),
        },
        {
          ...EACH_REST,
          edition: "classic",
          json: JSON.stringify({
            ...EACH_REST,
            additionalSpells: [{ known: { 1: { rest: { 1: ["shield", "darkness"] } } } }],
          }),
        },
      ],
      subclasses: SUBCLASSES.map(({ short_name, class: cls, additionalSpells, ...ref }) => ({
        ...ref,
        short_name,
        class_name: cls.name,
        class_source: cls.source,
        edition: ref.source === "XPHB" ? "one" : "classic",
        json: JSON.stringify({ ...ref, additionalSpells }),
      })),
      spellGrants: [
        ...SUBCLASS_GRANTS.map(([subclass, cls, spell_name, spell_source, level]) => ({
          spell_name,
          spell_source,
          granted_by: "subclasses",
          name: subclass.name,
          source: subclass.source,
          parent_name: cls.name,
          parent_source: cls.source,
          chosen: 0 as const,
          level,
        })),
        ...(
          [
            ["Darkvision", 0],
            ["Silence", 1],
          ] as const
        ).map(([spell_name, block]) => ({
          spell_name,
          spell_source: "PHB",
          granted_by: "subclasses",
          name: LAND.name,
          source: LAND.source,
          parent_name: DRUID.name,
          parent_source: DRUID.source,
          chosen: 0 as const,
          level: 3,
          block,
        })),
        ...(
          [
            ["races", DROW, 3, "Shield"],
            ["races", DROW, 5, "Darkness"],
            ["optional_features", OMEN, 0, "Shield"],
            ["feats", NIGHT_GIFT, 0, "Shield"],
            ["feats", EACH_REST, 0, "Shield"],
            ["feats", EACH_REST, 0, "Darkness"],
          ] as const
        ).map(([granted_by, row, level, spell_name]) => ({
          spell_name,
          spell_source: "PHB",
          granted_by,
          ...row,
          parent_name: "",
          parent_source: "",
          chosen: 0 as const,
          level,
        })),
        ...(
          [
            ["races", HEXBLOOD, 0, undefined],
            ["subraces", EARTH, 0, GENASI],
            ["subraces", MPMM_EARTH, 0, MPMM_GENASI],
            ["races", TIEFLING, 5, undefined],
            ["subraces", ASMODEUS, 0, TIEFLING],
            ["backgrounds", HAUNTED_ONE, 0, undefined],
            ["feats", GLOOM_TOUCHED, 0, undefined],
            ["optional_features", MIST_STANCE, 0, undefined],
          ] as const
        ).map(([granted_by, row, level, parent]) => ({
          spell_name:
            row === EARTH ? "Pass without Trace" : row === MPMM_EARTH ? "Fire Bolt" : "Darkness",
          spell_source: "PHB",
          granted_by,
          ...row,
          parent_name: parent?.name ?? "",
          parent_source: parent?.source ?? "",
          chosen: 0 as const,
          level,
        })),
      ],
    });
  });

  afterAll(() => {
    rmSync(dataDir, { recursive: true, force: true });
  });

  beforeEach(() => {
    opened = openTestDatabases();
    routes = characterSpellsRoutes(opened.charactersDb, dataDir, opened.homebrewDb);
  });

  afterEach(() => {
    opened.charactersDb.$client.close();
    opened.homebrewDb.$client.close();
  });

  it("404s an id that names no character", async () => {
    const res = await routes.request("/characters/nobody/spells");
    expect(res.status).toBe(404);
  });

  it("resolves a catalog spell to what a caster checks and its text", async () => {
    store(withSpells([{ ref: { name: "Shield", source: "PHB" }, prepared: true, origin: WIZARD }]));
    const [shield] = await spells();

    expect(shield).toEqual({
      resolved: true,
      name: "Shield",
      source: "PHB",
      prepared: true,
      origin: WIZARD,
      level: 1,
      school: "A",
      concentration: false,
      ritual: false,
      time: SHIELD.time,
      range: SHIELD.range,
      components: SHIELD.components,
      duration: SHIELD.duration,
      entries: [...SHIELD.entries, ...SHIELD.entriesHigherLevel],
    });
  });

  it("marks a spell something granted, and leaves a pick unmarked", async () => {
    store(
      withSpells([
        { ref: { name: "Shield", source: "PHB" }, granted: true },
        { ref: { name: "Shield", source: "PHB" }, origin: WIZARD },
      ]),
    );
    const [granted, picked] = await spells();

    expect(granted).toMatchObject({ name: "Shield", granted: true });
    expect(picked).not.toHaveProperty("granted");
  });

  it("carries the row a spell was picked for, of every kind the definition stores", async () => {
    const ref = { name: "Magic Initiate", source: "PHB" };
    const picks = {
      race: { kind: "race", ref },
      subrace: { kind: "subrace", ref, race: { name: "Elf", source: "PHB" } },
      background: { kind: "background", ref },
      feat: { kind: "feat", ref },
      optionalFeature: { kind: "optionalFeature", ref },
      classFeature: {
        kind: "classFeature",
        ref: { name: "Mystic Arcanum (6th level)", source: "PHB" },
        class: { name: "Warlock", source: "PHB" },
        level: 11,
      },
    } satisfies { [K in PickGrantor["kind"]]: Extract<PickGrantor, { kind: K }> };
    const grantors = Object.values(picks);
    store(withSpells(grantors.map((pickedFor) => ({ ref: SHIELD_REF, pickedFor }))));

    expect((await spells()).map((spell) => spell.pickedFor)).toEqual(
      grantors.map((by) =>
        by.kind === "classFeature" ? { kind: by.kind, ref: by.ref, level: by.level } : by,
      ),
    );
  });

  it("drops a casting fact that does not parse and keeps the rest", async () => {
    store(withSpells([{ ref: { name: "Detect Magic", source: "PHB" } }]));
    const [spell] = await spells();

    expect(spell).toMatchObject({ resolved: true, concentration: true, ritual: true });
    expect(spell).not.toHaveProperty("range");
    expect(spell).not.toHaveProperty("damageTypes");
    expect(spell).not.toHaveProperty("damageDice");
    expect(spell).toHaveProperty("time", [{ number: 1, unit: "action" }]);
    expect(spell).toHaveProperty("entries", []);
  });

  it("carries the first damage roll the text prints and every type the spell deals", async () => {
    store(withSpells([{ ref: { name: "Fire Bolt", source: "PHB" } }]));
    const [bolt] = await spells();

    expect(bolt).toMatchObject({ damageDice: "1d10", damageTypes: ["fire"] });
  });

  it("flags a spell attack and carries a cantrip's tiers and an upcast step", async () => {
    store(
      withSpells([
        { ref: { name: "Fire Bolt", source: "PHB" } },
        { ref: { name: "Fireball", source: "PHB" } },
      ]),
    );
    const [bolt, fireball] = await spells();

    expect(bolt).toMatchObject({
      attack: true,
      damageTiers: [
        { level: 1, dice: "1d10" },
        { level: 5, dice: "2d10" },
        { level: 11, dice: "3d10" },
        { level: 17, dice: "4d10" },
      ],
    });
    expect(fireball).toMatchObject({ damageDice: "8d6", damageUpcast: "1d6" });
    expect(fireball).not.toHaveProperty("attack");
  });

  it("carries the abilities a spell's save names, and none for a spell attack", async () => {
    store(
      withSpells([
        { ref: { name: "Fire Bolt", source: "PHB" } },
        { ref: { name: "Fireball", source: "PHB" } },
      ]),
    );
    const [bolt, fireball] = await spells();

    expect(fireball).toHaveProperty("saves", ["dex"]);
    expect(bolt).not.toHaveProperty("saves");
  });

  it("carries the dice a healing spell restores, its upcast step and its ability modifier", async () => {
    store(
      withSpells([
        { ref: { name: "Cure Wounds", source: "PHB" } },
        { ref: { name: "Prayer of Healing", source: "PHB" } },
        { ref: { name: "Aura of Vitality", source: "PHB" } },
        { ref: { name: "Fireball", source: "PHB" } },
      ]),
    );
    const [cure, prayer, aura, fireball] = await spells();

    expect(cure).toMatchObject({
      healingDice: "1d8",
      healingUpcast: "1d8",
      healingModifier: true,
    });
    expect(prayer).toMatchObject({ healingDice: "2d8", healingUpcast: "1d8" });
    expect(aura).toMatchObject({ healingDice: "2d6" });
    expect(aura).not.toHaveProperty("healingModifier");
    expect(fireball).not.toHaveProperty("healingDice");
  });

  it("counts a cantrip's beams by level from its text", async () => {
    store(withSpells([{ ref: { name: "Eldritch Blast", source: "PHB" } }]));
    const [blast] = await spells();

    expect(blast).toMatchObject({
      beamTiers: [
        { level: 5, count: 2 },
        { level: 11, count: 3 },
        { level: 17, count: 4 },
      ],
    });
  });

  it("resolves a homebrew spell by id and gives it no source", async () => {
    insertHomebrewSpell(opened.homebrewDb, "s", {
      name: "Glimmer",
      edition: "classic",
      level: 0,
      school: "V",
      duration: [{ type: "instant" }],
    });
    store(withSpells([{ ref: { homebrewId: "s" } }]));
    const [glimmer] = await spells();

    expect(glimmer).toMatchObject({
      resolved: true,
      name: "Glimmer",
      homebrewId: "s",
      level: 0,
      prepared: false,
    });
    expect(glimmer).not.toHaveProperty("source");
  });

  it("keeps holding a homebrew spell through a rename, since it holds the id", async () => {
    const glimmer: HomebrewSpellInput = {
      name: "Glimmer",
      edition: "classic",
      level: 0,
      school: "V",
      duration: [{ type: "instant" }],
    };
    insertHomebrewSpell(opened.homebrewDb, "s", glimmer);
    store(withSpells([{ ref: { homebrewId: "s" } }]));

    updateHomebrewSpell(opened.homebrewDb, "s", { ...glimmer, name: "Gleam" });

    expect(await spells()).toEqual([
      expect.objectContaining({ resolved: true, name: "Gleam", homebrewId: "s" }),
    ]);
  });

  describe("a spell a subclass grants", () => {
    const monk = (
      cls: { name: string; source: string },
      subclass: { name: string; source: string },
      level: number,
      spells: object[] = [],
      extra: object = {},
    ) => {
      const definition = withSpells(spells);
      store({
        ...definition,
        ...extra,
        levels: Array.from({ length: level }, (_, index) => ({
          class: cls,
          ...(index === 2 && { subclass }),
        })),
      } as CharacterDefinition);
    };
    const listed = async () =>
      (await spells()).map(({ name, source, fromGrantor, fromItem, cost, granted }) => ({
        name,
        source,
        fromGrantor,
        fromItem,
        cost,
        granted,
      }));

    it("lists a level 3 Way of Shadow Monk's spells, each with its Ki cost", async () => {
      monk(MONK, SHADOW, 3);
      const ki = { amount: 2, resource: "Ki" };
      expect(await listed()).toEqual([
        { name: "Darkness", source: "PHB", fromGrantor: SHADOW.name, cost: ki, granted: true },
        { name: "Darkvision", source: "PHB", fromGrantor: SHADOW.name, cost: ki, granted: true },
        { name: "Minor Illusion", source: "PHB", fromGrantor: SHADOW.name, granted: true },
        {
          name: "Pass without Trace",
          source: "PHB",
          fromGrantor: SHADOW.name,
          cost: ki,
          granted: true,
        },
        { name: "Silence", source: "PHB", fromGrantor: SHADOW.name, cost: ki, granted: true },
      ]);
    });

    it("lists a level 3 Warrior of Shadow Monk's spells, Darkness for a Focus Point", async () => {
      monk(MONK_ONE, WARRIOR_OF_SHADOW, 3);
      expect(await listed()).toEqual([
        {
          name: "Darkness",
          source: "XPHB",
          fromGrantor: WARRIOR_OF_SHADOW.name,
          cost: { amount: 1, resource: "Focus Point" },
          granted: true,
        },
        {
          name: "Minor Illusion",
          source: "XPHB",
          fromGrantor: WARRIOR_OF_SHADOW.name,
          granted: true,
        },
      ]);
    });

    it("lists sacred flame, granted by Moon Fire, for a Lunar Sorcery sorcerer", async () => {
      store({
        ...withSpells([]),
        levels: [{ class: SORCERER, subclass: LUNAR }],
      } as CharacterDefinition);
      expect(await listed()).toEqual([
        { name: "Sacred Flame", source: "PHB", fromGrantor: "Moon Fire", granted: true },
      ]);
    });

    it("lists no sacred flame for a sorcerer of no subclass", async () => {
      store({ ...withSpells([]), levels: [{ class: SORCERER }] } as CharacterDefinition);
      expect(await spells()).toEqual([]);
    });

    it("leaves out a spell the subclass grants at a later class level", async () => {
      monk(MONK, SUN_SOUL, 5);
      expect(await spells()).toEqual([]);
    });

    it("lists it from that class level", async () => {
      monk(MONK, SUN_SOUL, 6);
      expect((await spells()).map(({ name }) => name)).toEqual(["Burning Hands"]);
    });

    describe("from alternative blocks", () => {
      const druid = (spellBlocks: object[]) =>
        store({
          ...withSpells([]),
          levels: Array.from({ length: 3 }, (_, index) => ({
            class: DRUID,
            ...(index === 2 && { subclass: LAND }),
          })),
          spellBlocks,
        } as CharacterDefinition);

      it("lists the chosen block's spells alone, with that block's cost", async () => {
        druid([{ grantor: { kind: "subclass", ref: LAND, class: DRUID }, block: 1 }]);
        expect(await listed()).toEqual([
          {
            name: "Silence",
            source: "PHB",
            fromGrantor: LAND.name,
            cost: { amount: 1, resource: "Tide" },
            granted: true,
          },
        ]);
      });

      it("lists none until a block is chosen", async () => {
        druid([]);
        expect(await spells()).toEqual([]);
      });
    });

    it("lists nothing below the level that picks the subclass", async () => {
      store({
        ...withSpells([]),
        levels: [{ class: MONK }, { class: MONK }],
      } as CharacterDefinition);
      expect(await spells()).toEqual([]);
    });

    it("costs a granted entry the definition holds, once, and leaves a pick uncosted", async () => {
      monk(MONK, SHADOW, 3, [
        { ref: { name: "Darkness", source: "PHB" }, prepared: true, granted: true },
        { ref: { name: "Silence", source: "PHB" }, origin: WIZARD },
      ]);
      const all = await spells();
      expect(all.filter(({ name }) => name === "Darkness")).toEqual([
        expect.objectContaining({ cost: { amount: 2, resource: "Ki" } }),
      ]);
      expect(all[0]).not.toHaveProperty("fromGrantor");
      const silence = all.filter(({ name }) => name === "Silence");
      expect(silence).toHaveLength(1);
      expect(silence[0]).not.toHaveProperty("cost");
    });

    describe("and another row gives too", () => {
      const DARKNESS = { ref: { name: "Darkness", source: "PHB" }, prepared: true, granted: true };
      const darkness = async () => (await listed()).filter(({ name }) => name === "Darkness");
      const free = { name: "Darkness", source: "PHB", granted: true };
      const costed = { ...free, fromGrantor: SHADOW.name, cost: { amount: 2, resource: "Ki" } };

      it("lists a Tiefling Shadow Monk's free Darkness beside Way of Shadow's", async () => {
        monk(MONK, SHADOW, 5, [DARKNESS], { race: TIEFLING });
        expect(await darkness()).toEqual([free, costed]);
      });

      it("lists both where the definition lists neither", async () => {
        monk(MONK, SHADOW, 5, [], { race: TIEFLING });
        expect(await darkness()).toEqual([costed, { ...free, fromGrantor: TIEFLING.name }]);
      });

      it("leaves a feat's entry free", async () => {
        monk(MONK, SHADOW, 3, [DARKNESS], { feats: [GLOOM_TOUCHED] });
        expect(await darkness()).toEqual([free, costed]);
      });

      it("leaves a background's entry free", async () => {
        monk(MONK, SHADOW, 3, [DARKNESS], { background: HAUNTED_ONE });
        expect(await darkness()).toEqual([free, costed]);
      });

      it("leaves a subrace's entry free", async () => {
        monk(MONK, SHADOW, 3, [DARKNESS], { race: TIEFLING, subrace: ASMODEUS });
        expect(await darkness()).toEqual([free, costed]);
      });

      it("reads the race's grants under a homebrew subrace", async () => {
        monk(MONK, SHADOW, 5, [DARKNESS], { race: TIEFLING, subrace: { homebrewId: "h" } });
        expect(await darkness()).toEqual([free, costed]);
      });

      describe("and an equipped item attaches it", () => {
        const cloak = (equipped: boolean) => [
          {
            ref: { name: "Cloak of Shade", source: "DMG" },
            quantity: 1,
            carried: true,
            equipped,
            attuned: false,
          },
        ];
        const fromCloak = { ...free, fromItem: "Cloak of Shade" };

        it("lists the item's row beside the race's and the subclass's", async () => {
          monk(MONK, SHADOW, 5, [DARKNESS], { race: TIEFLING, inventory: cloak(true) });
          expect(await darkness()).toEqual([free, costed, fromCloak]);
        });

        it("lists it beside a feat's entry", async () => {
          monk(MONK, SHADOW, 3, [DARKNESS], { feats: [GLOOM_TOUCHED], inventory: cloak(true) });
          expect(await darkness()).toEqual([free, costed, fromCloak]);
        });

        it("lists it beside a background's entry", async () => {
          monk(MONK, SHADOW, 3, [DARKNESS], {
            background: HAUNTED_ONE,
            inventory: cloak(true),
          });
          expect(await darkness()).toEqual([free, costed, fromCloak]);
        });

        it("drops only the item's row once it is unequipped", async () => {
          monk(MONK, SHADOW, 5, [DARKNESS], { race: TIEFLING, inventory: cloak(false) });
          expect(await darkness()).toEqual([free, costed]);
        });
      });

      it("reads the entry as the subclass's before the race gives it", async () => {
        monk(MONK, SHADOW, 3, [DARKNESS], { race: TIEFLING });
        expect(await darkness()).toEqual([{ ...free, cost: costed.cost }]);
      });
    });

    describe("and an equipped item attaches it", () => {
      const cloak = {
        inventory: [
          {
            ref: { name: "Cloak of Shade", source: "DMG" },
            quantity: 1,
            carried: true,
            equipped: true,
            attuned: false,
          },
        ],
      };
      const darkness = async () =>
        (await spells())
          .filter(({ name }) => name === "Darkness")
          .map(({ fromItem, fromGrantor, cost }) => ({ fromItem, fromGrantor, cost }));
      const ki = { amount: 2, resource: "Ki" };

      it("lists the item's row beside the subclass's", async () => {
        monk(MONK, SHADOW, 3, [], cloak);
        expect(await darkness()).toEqual([
          { fromGrantor: SHADOW.name, cost: ki },
          { fromItem: "Cloak of Shade" },
        ]);
      });

      it("lists it beside the subclass's entry the definition holds", async () => {
        monk(
          MONK,
          SHADOW,
          3,
          [{ ref: { name: "Darkness", source: "PHB" }, prepared: true, granted: true }],
          cloak,
        );
        expect(await darkness()).toEqual([{ cost: ki }, { fromItem: "Cloak of Shade" }]);
      });
    });
  });

  describe("a spell a race, subrace, background, feat or optional feature grants", () => {
    const wizard = (level: number, extra: object, spells: object[] = []) =>
      store({
        ...withSpells(spells),
        ...extra,
        levels: Array.from({ length: level }, () => ({ class: WIZARD })),
      } as CharacterDefinition);
    const listed = async () =>
      (await spells()).map(({ name, fromGrantor, prepared, granted }) => ({
        name,
        fromGrantor,
        prepared,
        granted,
      }));
    const darkness = (fromGrantor: string) => ({
      name: "Darkness",
      fromGrantor,
      prepared: true,
      granted: true,
    });

    it("leaves out a race's spell below the character level that grants it", async () => {
      wizard(4, { race: TIEFLING });
      expect(await spells()).toEqual([]);
    });

    it("lists a race's spell from the character level that grants it", async () => {
      wizard(5, { race: TIEFLING });
      expect(await listed()).toEqual([darkness(TIEFLING.name)]);
    });

    it.each([
      [{ race: TIEFLING, subrace: ASMODEUS }, ASMODEUS.name],
      [{ background: HAUNTED_ONE }, HAUNTED_ONE.name],
      [{ feats: [GLOOM_TOUCHED] }, GLOOM_TOUCHED.name],
      [
        {
          optionalFeatures: [
            { ref: MIST_STANCE, featureType: "ED", grantedBy: { kind: "class", ref: MONK } },
          ],
        },
        MIST_STANCE.name,
      ],
    ])("lists the spell %o grants under %s", async (extra, name) => {
      wizard(1, extra);
      expect(await listed()).toEqual([darkness(name)]);
    });

    it("leaves out a spell the definition already lists", async () => {
      wizard(5, { race: TIEFLING }, [
        { ref: { name: "Darkness", source: "PHB" }, prepared: true, granted: true },
      ]);
      expect(await listed()).toEqual([
        { name: "Darkness", fromGrantor: undefined, prepared: true, granted: true },
      ]);
    });
  });

  describe("a spell a grantor lets the character cast a limited number of times", () => {
    const wizard = (level: number, extra: object, spells: object[] = []) =>
      store({
        ...withSpells(spells),
        ...extra,
        levels: Array.from({ length: level }, () => ({ class: WIZARD })),
      } as CharacterDefinition);
    const usesOf = async () => (await spells()).map(({ name, uses }) => ({ name, uses }));

    it("counts each spell of a race trait on its own, from the level that grants it", async () => {
      wizard(5, { race: DROW });
      expect(await usesOf()).toEqual([
        {
          name: "Darkness",
          uses: { key: "spell|race|PHB|Drow|Darkness", count: 1, reset: "long" },
        },
        { name: "Shield", uses: { key: "spell|race|PHB|Drow|Shield", count: 1, reset: "long" } },
      ]);
    });

    it("counts each spell of a rest-restored grant on its own, returning on either rest", async () => {
      wizard(1, { feats: [{ ref: EACH_REST }] });
      expect(await usesOf()).toEqual([
        {
          name: "Darkness",
          uses: { key: "spell|feat|PHB|Rest Gift|Darkness", count: 1, reset: "short" },
        },
        {
          name: "Shield",
          uses: { key: "spell|feat|PHB|Rest Gift|Shield", count: 1, reset: "short" },
        },
      ]);
    });

    it("spends the feature's own uses where it counts them and gives one spell", async () => {
      wizard(1, {
        optionalFeatures: [
          { ref: OMEN, featureType: "EI", grantedBy: { kind: "class", ref: MONK } },
        ],
      });
      expect(await usesOf()).toEqual([
        {
          name: "Shield",
          uses: {
            key: "optionalFeature|PHB|Sign of Ill Omen",
            count: 1,
            reset: "long",
            slot: true,
          },
        },
      ]);
    });

    it("casts as a homebrew effect on the feature rules, until the effect is deleted", async () => {
      wizard(1, {
        optionalFeatures: [
          { ref: OMEN, featureType: "EI", grantedBy: { kind: "class", ref: MONK } },
        ],
      });
      const recorded = await usesOf();
      insertHomebrewFeatureEffect(opened.homebrewDb, "ruling", {
        ...OMEN,
        mechanics: [{ kind: "spells", casting: "atWill" }],
      });
      expect(await usesOf()).toEqual([{ name: "Shield", uses: undefined }]);
      deleteHomebrewFeatureEffect(opened.homebrewDb, "ruling");
      expect(await usesOf()).toEqual(recorded);
    });

    it("counts a spell on its own where the feature counts no uses", async () => {
      wizard(1, { feats: [{ ref: NIGHT_GIFT }] });
      expect(await usesOf()).toEqual([
        {
          name: "Shield",
          uses: { key: "spell|feat|PHB|Night Gift|Shield", count: 1, reset: "long" },
        },
      ]);
    });

    it("counts the use of a spell the definition lists too, picked or granted", async () => {
      const shield = { ref: SHIELD_REF, prepared: true };
      wizard(1, { feats: [{ ref: NIGHT_GIFT }] }, [shield, { ...shield, granted: true }]);
      const key = "spell|feat|PHB|Night Gift|Shield";
      expect((await usesOf()).map(({ uses }) => uses?.key)).toEqual([key, key]);
    });

    it.each([
      [{ race: HEXBLOOD }, "Darkness", "spell|race|VRGR|Hexblood|Darkness"],
      [
        { race: GENASI, subrace: EARTH },
        "Pass without Trace",
        "spell|subrace|EEPC|Earth|Pass without Trace",
      ],
    ])(
      "counts one cast a long rest of a known spell a race trait records, for %o",
      async (extra, name, key) => {
        wizard(1, extra);
        expect(await usesOf()).toContainEqual({ name, uses: { key, count: 1, reset: "long" } });
      },
    );

    const warding = {
      race: { name: "Dwarf", source: "PHB" },
      subrace: { name: "Mark of Warding", source: "ERLW" },
    };

    it("counts one cast a long rest of a spell a dragonmark grants from 3rd level", async () => {
      wizard(3, warding);
      expect(await usesOf()).toEqual([
        {
          name: "Arcane Lock",
          uses: { key: "spell|learned|Wards and Seals|Arcane Lock", count: 1, reset: "long" },
        },
      ]);
    });

    it("grants a dragonmark's 3rd-level spell no sooner", async () => {
      wizard(2, warding);
      expect(await usesOf()).toEqual([]);
    });

    it("counts no cast of a cantrip a race trait's count reaches", async () => {
      wizard(1, { race: MPMM_GENASI, subrace: MPMM_EARTH });
      expect(await usesOf()).toEqual([{ name: "Fire Bolt", uses: undefined }]);
    });

    it("counts none for a spell no grantor limits", async () => {
      wizard(1, { race: DROW }, [{ ref: SHIELD_REF, prepared: true, origin: WIZARD }]);
      expect((await spells())[0]).not.toHaveProperty("uses");
    });
  });

  describe("a spell an item lets the character cast", () => {
    const held = (name: string, flags: { equipped: boolean; attuned?: boolean }) => ({
      ref: { name, source: "DMG" },
      quantity: 1,
      carried: true,
      attuned: false,
      ...flags,
    });

    it("lists it while the item is equipped, citing the item", async () => {
      store(withSpells([], [held("Ring of Shielding", { equipped: true })]));
      expect(await spells()).toEqual([
        expect.objectContaining({
          resolved: true,
          name: "Shield",
          source: "PHB",
          granted: true,
          prepared: true,
          fromItem: "Ring of Shielding",
        }),
      ]);
      expect((await spells())[0]).not.toHaveProperty("homebrewId");
    });

    describe("how the item casts it", () => {
      it("lists the charges a cast spends, the level and the DC the item prints", async () => {
        store(withSpells([], [{ ...held("Wand of Warding", { equipped: true }), id: "wand" }]));
        expect((await spells())[0]?.itemCasts).toEqual([
          {
            item: "Wand of Warding",
            entry: 0,
            id: "wand",
            level: 3,
            dc: 15,
            spend: { kind: "charges", cost: 2, max: 7 },
          },
        ]);
      });

      it("takes the maximum the entry states over the printed one", async () => {
        store(withSpells([], [{ ...held("Wand of Warding", { equipped: true }), chargesMax: 9 }]));
        expect((await spells())[0]?.itemCasts?.[0]?.spend).toEqual({
          kind: "charges",
          cost: 2,
          max: 9,
        });
      });

      it("lets each extra charge raise the level, to the cap the item prints", async () => {
        store(withSpells([], [held("Wand of Raising", { equipped: true })]));
        expect((await spells())[0]?.itemCasts?.[0]?.spend).toEqual({
          kind: "charges",
          cost: 1,
          max: 7,
          extra: 2,
        });
      });

      it("stops the extra charges at level 9 where the item prints no cap", async () => {
        store(withSpells([], [held("Wand of Mounting", { equipped: true })]));
        expect((await spells())[0]?.itemCasts?.[0]).toMatchObject({
          level: 8,
          spend: { kind: "charges", cost: 1, max: 7, extra: 1 },
        });
      });

      it("counts the casts a day returns, keyed by the item", async () => {
        store(withSpells([], [held("Cape of Warding", { equipped: true })]));
        expect((await spells())[0]?.itemCasts?.[0]).toEqual({
          item: "Cape of Warding",
          entry: 0,
          level: 1,
          dc: 15,
          spend: { kind: "uses", key: "Cape of Warding|daily|1", count: 1, reset: "long" },
        });
      });

      it("casts free what the item states no charges for", async () => {
        store(withSpells([], [held("Rod of Warding", { equipped: true })]));
        expect((await spells())[0]?.itemCasts?.[0]?.spend).toEqual({ kind: "free" });
      });

      it("casts free what the item casts at will", async () => {
        store(withSpells([], [held("Ring of Shielding", { equipped: true })]));
        expect((await spells())[0]?.itemCasts?.[0]).toMatchObject({
          level: 1,
          spend: { kind: "free" },
        });
      });

      it("rides on the entry of a spell the character picked, listing no row beside it", async () => {
        store(
          withSpells(
            [{ ref: SHIELD_REF, origin: WIZARD }],
            [held("Ring of Shielding", { equipped: true })],
          ),
        );
        const listed = await spells();
        expect(listed).toHaveLength(1);
        expect(listed[0]?.itemCasts).toHaveLength(1);
        expect(listed[0]).not.toHaveProperty("fromItem");
      });

      it("names no DC where the item prints none", async () => {
        store(withSpells([], [held("Cloak of Shade", { equipped: true })]));
        expect((await spells())[0]?.itemCasts?.[0]).not.toHaveProperty("dc");
      });
    });

    it("drops it once the item is unequipped", async () => {
      store(withSpells([], [held("Ring of Shielding", { equipped: false })]));
      expect(await spells()).toEqual([]);
    });

    it("drops it while the item is merged into a form, and lists it once the form ends", async () => {
      store(withSpells([], [held("Ring of Shielding", { equipped: true })]));
      const form = {
        ...defaultCharacterState(),
        wildShape: { name: "Wolf", source: "MM", hitPoints: { current: 11, maximum: 11 } },
      };
      updateCharacterState(opened.charactersDb, "1", form);
      expect(await spells()).toEqual([]);

      updateCharacterState(opened.charactersDb, "1", { ...form, wildShape: null });
      expect((await spells()).map(({ fromItem }) => fromItem)).toEqual(["Ring of Shielding"]);
    });

    it("waits for attunement where the item requires it", async () => {
      store(withSpells([], [held("Staff of Seeing", { equipped: true })]));
      expect(await spells()).toEqual([]);
    });

    it("lists it once attuned, and leaves out a name no row answers", async () => {
      store(withSpells([], [held("Staff of Seeing", { equipped: true, attuned: true })]));
      expect((await spells()).map(({ name, fromItem }) => ({ name, fromItem }))).toEqual([
        { name: "Detect Magic", fromItem: "Staff of Seeing" },
      ]);
    });

    it("leaves a spell the definition already lists as that entry", async () => {
      store(
        withSpells(
          [{ ref: SHIELD_REF, origin: WIZARD }],
          [held("Ring of Shielding", { equipped: true })],
        ),
      );
      const listed = await spells();
      const [shield] = listed;
      expect(listed).toHaveLength(1);
      expect(shield).not.toHaveProperty("fromItem");
    });

    it("lists its own row beside a spell another row grants, with no subclass in play", async () => {
      store({
        ...withSpells(
          [{ ref: { name: "Darkness", source: "PHB" }, prepared: true, granted: true }],
          [held("Cloak of Shade", { equipped: true })],
        ),
        race: TIEFLING,
      });
      expect(
        (await spells())
          .filter(({ name }) => name === "Darkness")
          .map(({ granted, fromItem }) => ({ granted, fromItem })),
      ).toEqual([{ granted: true }, { granted: true, fromItem: "Cloak of Shade" }]);
    });

    describe("by the alignment of the character's deity", () => {
      const worshipping = (extra: object) =>
        store({
          ...withSpells([], [held("Mace of Judgment", { equipped: true })]),
          ...extra,
        } as CharacterDefinition);
      const MORADIN = { name: "Moradin", source: "PHB", pantheon: "Dwarven" };

      it("adds the spells whose alignment matches the deity row's", async () => {
        worshipping({ deity: MORADIN });
        expect((await spells()).map(({ name }) => name)).toEqual(["Shield"]);
      });

      it("reads the alignment from the deity row, not the character's own", async () => {
        worshipping({
          deity: { name: "Bane", source: "PHB", pantheon: "Forgotten Realms" },
          alignment: "Neutral Evil",
        });
        expect(await spells()).toEqual([]);
      });

      it("adds none from an item that is not equipped", async () => {
        store({
          ...withSpells([], [held("Mace of Judgment", { equipped: false })]),
          deity: MORADIN,
        } as CharacterDefinition);
        expect(await spells()).toEqual([]);
      });

      it("merges with the item's own spells, listing each once", async () => {
        store({
          ...withSpells([], [held("Blade of Faith", { equipped: true })]),
          deity: MORADIN,
        } as CharacterDefinition);
        expect((await spells()).map(({ name }) => name)).toEqual(["Shield", "Detect Magic"]);
      });

      it("adds none for a character with no deity", async () => {
        worshipping({});
        expect(await spells()).toEqual([]);
      });

      it("adds none for a deity no row answers", async () => {
        worshipping({ deity: { ...MORADIN, name: "Nobody" } });
        expect(await spells()).toEqual([]);
      });
    });

    it("lists a spell once for the items that attach it, citing each", async () => {
      store(
        withSpells(
          [],
          [
            held("Ring of Shielding", { equipped: true }),
            held("Ring of Warding", { equipped: true }),
          ],
        ),
      );
      expect(await spells()).toEqual([
        expect.objectContaining({ name: "Shield", fromItem: "Ring of Shielding, Ring of Warding" }),
      ]);
    });

    it("lists it after the spells the definition holds", async () => {
      store(
        withSpells(
          [{ ref: SHIELD_REF, origin: WIZARD }],
          [held("Staff of Seeing", { equipped: true, attuned: true })],
        ),
      );
      expect((await spells()).map((spell) => spell.name)).toEqual(["Shield", "Detect Magic"]);
    });
  });

  it("lists a reference nothing answers, in order, with its stored name", async () => {
    store(
      withSpells([
        { ref: { name: "Lost Spell", source: "PHB" } },
        { ref: { homebrewId: "gone" } },
        { ref: { name: "Shield", source: "PHB" } },
      ]),
    );

    expect(await spells()).toEqual([
      { resolved: false, name: "Lost Spell", source: "PHB", prepared: false },
      { resolved: false, name: "Homebrew", homebrewId: "gone", prepared: false },
      expect.objectContaining({ resolved: true, name: "Shield" }),
    ]);
  });
});
