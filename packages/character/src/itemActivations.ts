/**
 * What using an item does to the character who uses it, keyed `(name, source)`: the ongoing
 * effect it starts, in the mechanics a spell's effect records, and what the use spends. An item
 * absent here applies nothing; one in `NARRATIVE` has an effect on its user that the sheet
 * leaves to the table, because it lands on others, is a choice among effects, or is no value
 * the sheet holds. A homebrew item has no record.
 *
 * `consumes` uses one up, `charges` expends that many of the item's charges, and `uses` limits
 * the activation to `count` between rests, or with `byRound` gives the effect `count` rounds a
 * rest, summed across its activations as an encounter's rounds pass. `worn` offers it only while the item is equipped and
 * attuned where `attunes` says it must be. `abilityScores` are scores the effect sets, each counting only where
 * higher, as a worn item's do. `printedSpeedWhileActive` holds the speed change the item's row
 * prints back until the effect runs.
 */
import { featureUsesKey } from "./keys.ts";
import type { Ability } from "./refs.ts";
import { type OngoingEffect, spellOngoingEffects } from "./spellOngoingEffects.ts";

export type ItemActivation = OngoingEffect & {
  consumes?: true;
  charges?: number;
  uses?: { count: number; reset: "short" | "long"; byRound?: true };
  worn?: true;
  /** A worn item that requires attunement offers it only while attuned. */
  attunes?: true;
  abilityScores?: Partial<Record<Ability, number>>;
  /** The speed change the item's row prints applies only while this effect runs, not for as long as it is worn. */
  printedSpeedWhileActive?: true;
};

type ActivationRecord = { item: string; sources: readonly string[]; activation: ItemActivation };

const BOTH = ["DMG", "XDMG"];
const MINUTE = 10;
const HOUR = 600;
const DAY = 14400;

const RESISTANCES = [
  "acid",
  "cold",
  "fire",
  "force",
  "lightning",
  "necrotic",
  "poison",
  "psychic",
  "radiant",
  "thunder",
];
const PHYSICAL = ["bludgeoning", "piercing", "slashing"];
const ALL_DAMAGE = [...RESISTANCES, ...PHYSICAL];
const NONMAGICAL = PHYSICAL.map((type) => `nonmagical ${type}`);

const GIANT_STRENGTH = [
  ["Hill", 21],
  ["Frost", 23],
  ["Stone", 23],
  ["Fire", 25],
  ["Cloud", 27],
  ["Storm", 29],
] as const;

/** The recorded effect of the spell, for an item that grants the spell's effect on its user. */
const likeSpell = (spell: string, source: string, effect = spell) =>
  spellOngoingEffects({ name: spell, source }).find((each) => each.name === effect);

const consumed = (
  item: string,
  sources: readonly string[],
  rest: Omit<ItemActivation, "name" | "consumes">,
): ActivationRecord => ({ item, sources, activation: { name: item, consumes: true, ...rest } });

const RECORDS: ActivationRecord[] = [
  ...RESISTANCES.map((type) =>
    consumed(`Potion of ${type[0]?.toUpperCase()}${type.slice(1)} Resistance`, BOTH, {
      rounds: HOUR,
      mechanics: [{ kind: "defense", resist: [type] }],
    }),
  ),
  consumed("Potion of Invulnerability", BOTH, {
    rounds: MINUTE,
    mechanics: [{ kind: "defense", resist: ALL_DAMAGE }],
  }),
  consumed("Potion of Climbing", BOTH, {
    rounds: HOUR,
    mechanics: [{ kind: "speed", equalToWalk: ["climb"] }],
  }),
  consumed("Potion of Flying", BOTH, {
    rounds: HOUR,
    mechanics: [{ kind: "speed", equalToWalk: ["fly"] }],
  }),
  ...GIANT_STRENGTH.map(([giant, score]) =>
    consumed(`Potion of ${giant} Giant Strength`, BOTH, {
      rounds: HOUR,
      mechanics: [],
      abilityScores: { str: score },
    }),
  ),
  consumed("Potion of Speed", ["DMG"], {
    rounds: MINUTE,
    mechanics: likeSpell("Haste", "PHB")?.mechanics ?? [],
    after: likeSpell("Haste", "PHB")?.after,
  }),
  consumed("Potion of Speed", ["XDMG"], {
    rounds: MINUTE,
    mechanics: likeSpell("Haste", "XPHB")?.mechanics ?? [],
  }),
  consumed("Potion of Growth", ["XDMG"], {
    rounds: MINUTE,
    mechanics: likeSpell("Enlarge/Reduce", "XPHB", "Enlarge/Reduce (Enlarge)")?.mechanics ?? [],
  }),
  consumed("Potion of Gaseous Form", ["DMG"], {
    rounds: HOUR,
    mechanics: likeSpell("Gaseous Form", "PHB")?.mechanics ?? [],
  }),
  consumed("Potion of Gaseous Form", ["XDMG"], {
    rounds: HOUR,
    mechanics: likeSpell("Gaseous Form", "XPHB")?.mechanics ?? [],
  }),
  consumed("Antitoxin (vial)", ["PHB"], {
    rounds: HOUR,
    mechanics: [
      { kind: "roll", roll: "save", advantage: true, against: "saving throws against poison" },
    ],
  }),
  consumed("Antitoxin", ["XPHB"], {
    rounds: HOUR,
    mechanics: [
      {
        kind: "roll",
        roll: "save",
        advantage: true,
        against: "saving throws to avoid or end the Poisoned condition",
      },
    ],
  }),
  consumed("Potion of Psionic Fortitude", ["PaBTSO"], {
    rounds: HOUR,
    mechanics: [
      {
        kind: "roll",
        roll: "save",
        advantage: true,
        against: "saving throws to avoid or end the charmed or stunned condition",
      },
    ],
  }),
  consumed("Murgaxor's Elixir of Life", ["SCC"], {
    rounds: DAY,
    lasts: "long",
    mechanics: [{ kind: "roll", roll: "deathSave", advantage: true }],
  }),
  consumed("Muroosa Balm", ["EGW"], {
    rounds: HOUR,
    mechanics: [{ kind: "defense", resist: ["fire"] }],
  }),
  consumed("Medal of Muscle", ["CRCotN"], {
    rounds: HOUR,
    mechanics: [
      { kind: "roll", roll: "check", abilities: ["str"], advantage: true },
      { kind: "roll", roll: "save", abilities: ["str"], advantage: true },
    ],
  }),
  consumed("Medal of Wit", ["CRCotN"], {
    rounds: HOUR,
    mechanics: [
      { kind: "roll", roll: "check", abilities: ["int"], advantage: true },
      { kind: "roll", roll: "save", abilities: ["int"], advantage: true },
    ],
  }),
  consumed("Medal of the Conch", ["CRCotN"], {
    rounds: HOUR,
    mechanics: [{ kind: "speed", equalToWalk: ["swim"] }],
  }),
  {
    item: "Star Card",
    sources: ["BMT"],
    activation: {
      name: "Star Card",
      rounds: 100,
      uses: { count: 1, reset: "long" },
      mechanics: [{ kind: "roll", roll: "save", advantage: true }],
    },
  },
  {
    item: "Boots of Speed",
    sources: BOTH,
    activation: {
      name: "Boots of Speed",
      worn: true,
      attunes: true,
      rounds: 100,
      uses: { count: 100, reset: "long", byRound: true },
      printedSpeedWhileActive: true,
      mechanics: [{ kind: "speed", double: true }],
    },
  },
  ...["Black", "Blue", "Green", "Red", "White"].map(
    (colour): ActivationRecord => ({
      item: `${colour} Dragon Mask`,
      sources: [colour === "Black" ? "HotDQ" : "RoTOS"],
      activation: {
        name: `${colour} Dragon Mask`,
        worn: true,
        attunes: true,
        rounds: 50,
        uses: { count: 1, reset: "long" },
        mechanics: [{ kind: "sense", name: "blindsight", range: 30 }],
      },
    }),
  ),
  consumed("Pixie Dust", ["WBtW"], {
    rounds: MINUTE,
    mechanics: [{ kind: "speed", fly: 30 }],
  }),
  {
    item: "Wings of Flying",
    sources: BOTH,
    activation: {
      name: "Wings of Flying",
      worn: true,
      attunes: true,
      rounds: HOUR,
      mechanics: [{ kind: "speed", fly: 60 }],
    },
  },
  {
    item: "Armor of Invulnerability",
    sources: ["DMG"],
    activation: {
      name: "Armor of Invulnerability",
      worn: true,
      attunes: true,
      rounds: 100,
      uses: { count: 1, reset: "long" },
      mechanics: [{ kind: "defense", immune: NONMAGICAL }],
    },
  },
  {
    item: "Armor of Invulnerability",
    sources: ["XDMG"],
    activation: {
      name: "Armor of Invulnerability",
      worn: true,
      attunes: true,
      rounds: 100,
      uses: { count: 1, reset: "long" },
      mechanics: [{ kind: "defense", immune: PHYSICAL }],
    },
  },
  {
    item: "Gem of Seeing",
    sources: BOTH,
    activation: {
      name: "Gem of Seeing",
      rounds: 100,
      charges: 1,
      mechanics: [{ kind: "sense", name: "truesight", range: 120 }],
    },
  },
  {
    item: "Winged Boots",
    sources: ["XDMG"],
    activation: {
      name: "Winged Boots",
      worn: true,
      attunes: true,
      rounds: HOUR,
      charges: 1,
      mechanics: [{ kind: "speed", fly: 30 }],
    },
  },
  {
    item: "Nimbus Coronet",
    sources: ["BGG"],
    activation: {
      name: "Nimbus Coronet",
      worn: true,
      attunes: true,
      rounds: MINUTE,
      uses: { count: 1, reset: "long" },
      mechanics: [
        { kind: "speed", fly: 60 },
        { kind: "defense", resist: PHYSICAL },
      ],
    },
  },
  {
    item: "Mythallar Cloak",
    sources: ["NF"],
    activation: {
      name: "Mythallar Cloak",
      worn: true,
      attunes: true,
      rounds: MINUTE,
      charges: 1,
      mechanics: [{ kind: "speed", fly: 30 }],
    },
  },
  {
    item: "Moon Card",
    sources: ["BMT"],
    activation: {
      name: "Moon Card",
      rounds: MINUTE,
      uses: { count: 1, reset: "long" },
      mechanics: [{ kind: "defense", resist: PHYSICAL }],
    },
  },
  {
    item: "Shield of the Blazing Dreadnought",
    sources: ["BGG"],
    activation: {
      name: "Shield of the Blazing Dreadnought",
      worn: true,
      attunes: true,
      rounds: MINUTE,
      uses: { count: 1, reset: "long" },
      mechanics: [{ kind: "defense", immune: ["fire"] }],
    },
  },
  {
    item: "Stormgirdle (Dormant)",
    sources: ["EGW"],
    activation: {
      name: "Stormgirdle (Dormant)",
      worn: true,
      attunes: true,
      rounds: MINUTE,
      uses: { count: 1, reset: "long" },
      mechanics: [{ kind: "defense", immune: ["lightning", "thunder"] }],
    },
  },
  {
    item: "Shrieking Greaves",
    sources: ["BMT"],
    activation: {
      name: "Shrieking Greaves",
      worn: true,
      attunes: true,
      rounds: MINUTE,
      charges: 1,
      mechanics: [
        { kind: "speed", bonus: 30 },
        { kind: "roll", roll: "save", abilities: ["dex"], advantage: true },
      ],
    },
  },
  {
    item: "Powered Armor",
    sources: ["QftIS"],
    activation: {
      name: "Powered Armor",
      worn: true,
      rounds: HOUR,
      charges: 1,
      mechanics: [{ kind: "speed", equalToWalk: ["fly"] }],
    },
  },
];

/**
 * Items whose use has an effect on the user that the sheet does not apply: a state the
 * mechanics cannot say (invisibility, a form, a charm), an effect that lands on another
 * creature, or one that ends on a trigger the sheet does not watch.
 */
const NARRATIVE: readonly (readonly [string, readonly string[]])[] = [
  ["+1 All-Purpose Tool", ["TCE"]],
  ["+2 All-Purpose Tool", ["TCE"]],
  ["+3 All-Purpose Tool", ["TCE"]],
  ["Accounting and Valuation of All Things", ["CoA"]],
  ["Amulet of the Black Skull", ["ToA"]],
  ["Animated Shield", BOTH],
  ["Antigravity Belt", ["QftIS"]],
  ["Azorius Keyrune", ["GGR"]],
  ["Baba Yaga's Mortar and Pestle", ["TCE"]],
  ["Bag of Beans", BOTH],
  ["Banner of the Krig Rune", ["SKT"]],
  ["Black Sap", ["EGW"]],
  ["Blasted Goggles", ["BMT"]],
  ["Blight Ichor", ["EGW"]],
  ["Cap of Vanishing", ["WttHC"]],
  ["Cape of Enlargement", ["PaBTSO"]],
  ["Cloak of Billowing", ["WttHC", "XDMG"]],
  ["Cloak of Displacement", BOTH],
  ["Cloak of Invisibility", ["XDMG"]],
  ["Clockwork Dog", ["SKT"]],
  ["Condensed Order", ["CoA"]],
  ["Cube of Force", ["DMG"]],
  ["Cuddly Strixhaven Mascot", ["SCC"]],
  ["Danoth's Visor (Awakened)", ["EGW"]],
  ["Deck of Wild Cards", ["BMT"]],
  ["Devotee's Censer", ["TCE"]],
  ["Dimensional Loop", ["AI"]],
  ["Dust of Deliciousness", ["EGW"]],
  ["Dust of Disappearance", BOTH],
  ["Eldritch Claw Tattoo", ["TCE"]],
  ["Eldritch Staff", ["WBtW"]],
  ["Elemental Essence Shard (Earth)", ["TCE"]],
  ["Faerie Dust", ["SKT"]],
  ["Fates Card", ["BMT"]],
  ["Feather of Diatryma Summoning", ["WDH"]],
  ["Gauntlets of Rage", ["CoA"]],
  ["Ghost Step Tattoo", ["TCE"]],
  ["Gold Canary Figurine of Wondrous Power", ["FTD"]],
  ["Hat of Vortexes", ["NF"]],
  ["Holy Symbol of Ravenkind", ["CoS"]],
  ["Horror Trinket", ["VRGR"]],
  ["House of Cards", ["BMT"]],
  ["Illuminator's Tattoo", ["TCE"]],
  ["Infernal Tack", ["MTF"]],
  ["Insect Repellent (greasy salve)", ["ToA"]],
  ["Iron Flask", BOTH],
  ["Knight Card", ["BMT"]],
  ["Kyrzin's Ooze", ["ERLW"]],
  ["Leather Golem Armor", ["LLK"]],
  ["Mace of Disruption", ["XDMG"]],
  ["Mask of Changed Appearance", ["NF"]],
  ["Medal of the Horizonback", ["CRCotN"]],
  ["Medal of the Maze", ["CRCotN"]],
  ["Medal of the Wetlands", ["CRCotN"]],
  ["Moodmark Paint", ["GGR"]],
  ["Moonblade", ["DMG"]],
  ["Mythallar Bracelet", ["NF"]],
  ["Nightfall Pearl", ["EGW"]],
  ["Perfume", ["XPHB"]],
  ["Perfume of Bewitching", ["XDMG", "XGE"]],
  ["Philter of Love", BOTH],
  ["Platinum Scarf", ["FTD"]],
  ["Potion of Comprehension", ["WDMM"]],
  ["Potion of Dragon's Majesty", ["FTD"]],
  ["Potion of Giant Size", ["SKT"]],
  ["Potion of Greater Invisibility", ["XDMG"]],
  ["Potion of Invisibility", BOTH],
  ["Potion of Polychromy", ["DitLCoT"]],
  ["Potion of Vitality", BOTH],
  ["Potion of Watchful Rest", ["WDMM"]],
  ["Potion of Water Breathing", BOTH],
  ["Powered Armor", ["LLK"]],
  ["Ring of Mind Shielding", BOTH],
  ["Ring of Red Fury", ["CRCotN"]],
  ["Ring of the Orator", ["PaBTSO"]],
  ["Ring of X-ray Vision", BOTH],
  ["Robe of Eyes", BOTH],
  ["Robe of Scintillating Colors", BOTH],
  ["Ruby Weave Gem", ["FTD"]],
  ["Ruin's Wake (Exalted)", ["EGW"]],
  ["Sapphire Buckler", ["FTD"]],
  ["Scarab of Protection", ["DMG"]],
  ["Shadowfell Shard", ["TCE"]],
  ["Shard of Xeluan", ["KftGV"]],
  ["Shield of the Cavalier", ["XDMG"]],
  ["Sinda berries (10)", ["ToA"]],
  ["Soothsalts", ["EGW"]],
  ["Spaceship Trinket", ["QftIS"]],
  ["Spies' Murmur", ["GGR"]],
  ["Staff of the Adder", BOTH],
  ["Staff of the Python", ["XDMG"]],
  ["Stormgirdle (Awakened)", ["EGW"]],
  ["Theki Root", ["EGW"]],
  ["Trinket", ["CoS"]],
  ["Wand of Enemy Detection", BOTH],
  ["War Horn of Valor", ["BGG"]],
  ["Will of the Talon (Awakened)", ["EGW"]],
  ["Will of the Talon (Dormant)", ["EGW"]],
  ["Will of the Talon (Exalted)", ["EGW"]],
  // Flight is a 4-hour budget that regains 2 hours per 12 idle hours, not on a rest.
  ["Winged Boots", ["DMG"]],
  ["Wyrmreaver Gauntlets", ["BGG"]],
];

/** An item activation's entry in the state's `featureUses`, shared by every copy of the item. */
export const itemUsesKey = (item: { name: string; source: string }): string =>
  featureUsesKey(["item", item.source], item.name);

const key = (name: string, source: string) => `${name}|${source}`;

const BY_ITEM = new Map(
  RECORDS.flatMap(({ item, sources, activation }) =>
    sources.map((source) => [key(item, source), activation] as const),
  ),
);

const MARKED = new Set(
  NARRATIVE.flatMap(([name, sources]) => sources.map((source) => key(name, source))),
);

/** The activation recorded for `item`, or undefined where none is. */
export const itemActivation = (item: {
  name: string;
  source?: string;
}): ItemActivation | undefined =>
  item.source === undefined ? undefined : BY_ITEM.get(key(item.name, item.source));

/** Whether the sheet records `item`'s effect on its user: applied by an activation, or left to the table by the narrative mark. */
export const itemEffectRecorded = (item: { name: string; source?: string }): boolean =>
  itemActivation(item) !== undefined ||
  (item.source !== undefined && MARKED.has(key(item.name, item.source)));

/** The names every activation goes by, for a check that none shares a feature's or a spell effect's. */
export const ITEM_ACTIVATION_NAMES: readonly string[] = RECORDS.map(
  ({ activation }) => activation.name,
);

/** The `(name, source)` of every item that records an activation or the narrative mark, for a check against the catalog. */
export const ITEMS_WITH_EFFECTS: readonly (readonly [string, string])[] = [
  ...RECORDS.flatMap(({ item, sources }) => sources.map((source) => [item, source] as const)),
  ...NARRATIVE.flatMap(([name, sources]) => sources.map((source) => [name, source] as const)),
];
