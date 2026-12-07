/**
 * What using an item does to the character who uses it, keyed `(name, source)`: the ongoing
 * effect it starts, in the mechanics a spell's effect records, and what the use spends. An item
 * absent here applies nothing; one in `NARRATIVE` has an effect on its user that the sheet
 * leaves to the table, because it lands on others, is a choice among effects, or is no value
 * the sheet holds. A homebrew item has no record.
 *
 * `consumes` uses one up, `charges` expends that many of the item's charges, and `uses` limits
 * the activation to `count` between rests. `worn` offers it only while the item is equipped and
 * attuned where it must be. `abilityScores` are scores the effect sets, each counting only where
 * higher, as a worn item's do. `printedSpeedWhileActive` holds the speed change the item's row
 * prints back until the effect runs.
 */
import { featureUsesKey } from "./keys.ts";
import { effectRemoved, itemEffectStarted } from "./ongoingEffects.ts";
import type { Ability, ContentRef } from "./refs.ts";
import { type OngoingEffect, spellOngoingEffects } from "./spellOngoingEffects.ts";
import {
  type CharacterState,
  featureUsesSpent,
  itemChargesSpent,
  withFeatureUse,
  withItemChargesSpent,
} from "./state.ts";

export type ItemActivation = OngoingEffect & {
  consumes?: true;
  charges?: number;
  uses?: { count: number; reset: "short" | "long" };
  worn?: true;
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
const ALL_DAMAGE = [...RESISTANCES, "bludgeoning", "piercing", "slashing"];
const NONMAGICAL = ["bludgeoning", "piercing", "slashing"].map((type) => `nonmagical ${type}`);

const GIANT_STRENGTH = [
  ["Hill", 21],
  ["Frost", 23],
  ["Stone", 23],
  ["Fire", 25],
  ["Cloud", 27],
  ["Storm", 29],
] as const;

/** The mechanics of the spell's recorded effect, for an item that grants the spell's effect on its user. */
const likeSpell = (spell: string, source: string, effect = spell) =>
  spellOngoingEffects({ name: spell, source }).find((each) => each.name === effect)?.mechanics ??
  [];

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
  consumed("Potion of Speed", ["DMG"], { rounds: MINUTE, mechanics: likeSpell("Haste", "PHB") }),
  consumed("Potion of Speed", ["XDMG"], { rounds: MINUTE, mechanics: likeSpell("Haste", "XPHB") }),
  consumed("Potion of Growth", ["XDMG"], {
    rounds: MINUTE,
    mechanics: likeSpell("Enlarge/Reduce", "XPHB", "Enlarge/Reduce (Enlarge)"),
  }),
  consumed("Potion of Gaseous Form", ["DMG"], {
    rounds: HOUR,
    mechanics: likeSpell("Gaseous Form", "PHB"),
  }),
  consumed("Potion of Gaseous Form", ["XDMG"], {
    rounds: HOUR,
    mechanics: likeSpell("Gaseous Form", "XPHB"),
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
      printedSpeedWhileActive: true,
      mechanics: [{ kind: "speed", double: true }],
    },
  },
  {
    item: "Armor of Invulnerability",
    sources: BOTH,
    activation: {
      name: "Armor of Invulnerability",
      worn: true,
      rounds: 100,
      uses: { count: 1, reset: "long" },
      mechanics: [{ kind: "defense", immune: NONMAGICAL }],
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
      rounds: HOUR,
      charges: 1,
      mechanics: [{ kind: "speed", fly: 30 }],
    },
  },
  {
    item: "Powered Armor",
    sources: ["QftIS"],
    activation: {
      name: "Powered Armor",
      worn: true,
      rounds: MINUTE,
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
  ["Accounting and Valuation of All Things", ["CoA"]],
  ["Animated Shield", BOTH],
  ["Antigravity Belt", ["QftIS"]],
  ["Blasted Goggles", ["BMT"]],
  ["Cap of Vanishing", ["WttHC"]],
  ["Cape of Enlargement", ["PaBTSO"]],
  ["Cloak of Billowing", ["WttHC", "XDMG"]],
  ["Cloak of Invisibility", ["XDMG"]],
  ["Deck of Wild Cards", ["BMT"]],
  ["Devotee's Censer", ["TCE"]],
  ["Dimensional Loop", ["AI"]],
  ["Eldritch Claw Tattoo", ["TCE"]],
  ["Ghost Step Tattoo", ["TCE"]],
  ["Horror Trinket", ["VRGR"]],
  ["Illuminator's Tattoo", ["TCE"]],
  ["Leather Golem Armor", ["LLK"]],
  ["Mace of Disruption", ["XDMG"]],
  ["Medal of the Maze", ["CRCotN"]],
  ["Mythallar Bracelet", ["NF"]],
  ["Perfume", ["XPHB"]],
  ["Philter of Love", BOTH],
  ["Potion of Comprehension", ["WDMM"]],
  ["Potion of Giant Size", ["SKT"]],
  ["Potion of Greater Invisibility", ["XDMG"]],
  ["Potion of Invisibility", BOTH],
  ["Potion of Watchful Rest", ["WDMM"]],
  ["Potion of Water Breathing", BOTH],
  ["Ring of Mind Shielding", BOTH],
  ["Ring of Red Fury", ["CRCotN"]],
  ["Ring of X-ray Vision", BOTH],
  ["Shadowfell Shard", ["TCE"]],
  ["Shard of Xeluan", ["KftGV"]],
  ["Shield of the Blazing Dreadnought", ["BGG"]],
  ["Sinda berries (10)", ["ToA"]],
  ["Spies' Murmur", ["GGR"]],
  ["Staff of the Adder", BOTH],
  ["Staff of the Python", ["XDMG"]],
  ["Stormgirdle (Awakened)", ["EGW"]],
  ["Stormgirdle (Dormant)", ["EGW"]],
  ["Theki Root", ["EGW"]],
  ["Trinket", ["CoS"]],
  ["Will of the Talon (Awakened)", ["EGW"]],
  ["Will of the Talon (Dormant)", ["EGW"]],
  ["Will of the Talon (Exalted)", ["EGW"]],
];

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

/** An item activation's entry in the state's `featureUses`, shared by every copy of the item. */
export const itemUsesKey = (item: { name: string; source: string }): string =>
  featureUsesKey(["item", item.source], item.name);

/**
 * The state after using `item`: its effect running afresh, the charges it expends taken from
 * the entry `id` of `ids` (the entries the definition lists) with `max` charges, and a limited
 * use spent. Throws a RangeError where the item has no recorded activation, too few charges
 * are left or no use is.
 */
export function itemActivated(
  state: CharacterState,
  item: ContentRef,
  entry: { id: string; ids: ReadonlySet<string>; chargesMax: number | null },
): CharacterState {
  const activation = itemActivation(item);
  if (!activation) throw new RangeError(`${item.name} records no effect on its user`);
  let spent = state;
  if (activation.charges !== undefined) {
    if (entry.chargesMax === null) throw new RangeError(`${item.name} counts no charges`);
    const used = itemChargesSpent(state, entry.id, entry.chargesMax) + activation.charges;
    if (used > entry.chargesMax) throw new RangeError(`${item.name} has too few charges left`);
    spent = withItemChargesSpent(spent, entry.ids, entry.id, used);
  }
  if (activation.uses) {
    const key = itemUsesKey(item);
    const used = featureUsesSpent(spent, key, activation.uses.count);
    if (used >= activation.uses.count) throw new RangeError(`${item.name} has no use left`);
    spent = withFeatureUse(spent, key, used + 1);
  }
  return itemEffectStarted(effectRemoved(spent, activation.name), activation.name, item);
}

/** The `(name, source)` of every item that records an activation or the narrative mark, for a check against the catalog. */
export const ITEMS_WITH_EFFECTS: readonly (readonly [string, string])[] = [
  ...RECORDS.flatMap(({ item, sources }) => sources.map((source) => [item, source] as const)),
  ...NARRATIVE.flatMap(([name, sources]) => sources.map((source) => [name, source] as const)),
];
