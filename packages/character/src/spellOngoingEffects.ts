/**
 * The ongoing effects a spell cast on the character has, keyed `(name, source)`, in the
 * mechanics the sheet applies while it lasts. A spell with several to choose from, such as
 * Protection from Energy's damage types, records one effect per choice. What a record leaves
 * out is the table's: a benefit on another creature, a trigger, or a rule the mechanics cannot
 * say, except what a spell leaves when it ends (`after`). `rounds` is the duration the sheet
 * counts down in an encounter, ten to the minute, so an hour is 600; `lasts: "long"` keeps an
 * effect through a short rest.
 *
 * A resistance to nonmagical damage names `nonmagical` and the type, or `nonmagical` alone for
 * every type, which damage entry applies unless the damage is marked magical.
 */
import type { Mechanic } from "./featureMechanics.ts";
import type { ContentRef } from "./refs.ts";

export type OngoingEffect = {
  /** What the running effect is called in the state and on the values it changes. */
  name: string;
  /** What to call this choice where the spell offers several; absent for a spell with one effect. */
  choice?: string;
  rounds?: number;
  lasts?: "long";
  mechanics: Mechanic[];
  /** What the spell leaves on the character when the effect ends, held as conditions until the player clears them. */
  after?: { conditions?: ContentRef[]; custom?: string[] };
};

type SpellRecord = { spell: string; sources: readonly string[]; effects: OngoingEffect[] };

export const BOTH = ["PHB", "XPHB"];
const DAMAGE_TYPES = [
  "acid",
  "bludgeoning",
  "cold",
  "fire",
  "force",
  "lightning",
  "necrotic",
  "piercing",
  "poison",
  "psychic",
  "radiant",
  "slashing",
  "thunder",
];
const ELEMENTS = ["acid", "cold", "fire", "lightning", "thunder"];
const NONMAGICAL = ["bludgeoning", "piercing", "slashing"].map((type) => `nonmagical ${type}`);
const SKILLS = [
  "acrobatics",
  "animal handling",
  "arcana",
  "athletics",
  "deception",
  "history",
  "insight",
  "intimidation",
  "investigation",
  "medicine",
  "nature",
  "perception",
  "performance",
  "persuasion",
  "religion",
  "sleight of hand",
  "stealth",
  "survival",
];
const ABILITY_NAMES = {
  str: "Strength",
  dex: "Dexterity",
  con: "Constitution",
  int: "Intelligence",
  wis: "Wisdom",
  cha: "Charisma",
} as const;
const ABILITIES = ["str", "dex", "con", "int", "wis", "cha"] as const;

const BENEFICIARY: { [choice: string]: (typeof ABILITIES)[number] } = {
  "Bear's Endurance": "con",
  "Bull's Strength": "str",
  "Cat's Grace": "dex",
  "Eagle's Splendor": "cha",
  "Fox's Cunning": "int",
  "Owl's Wisdom": "wis",
};

const title = (phrase: string) =>
  phrase.replace(/\b\w+/g, (word) =>
    word === "of" ? word : word.replace(/^\w/, (letter) => letter.toUpperCase()),
  );
const resist = (...types: string[]): Mechanic => ({ kind: "defense", resist: types });
const immune = (...types: string[]): Mechanic => ({ kind: "defense", immune: types });
const armorClass = (value: number): Mechanic => ({ kind: "armorClass", value });
const savesAdvantage = (against: string | undefined, ...abilities: (typeof ABILITIES)[number][]) =>
  ({
    kind: "roll",
    roll: "save",
    advantage: true,
    ...(abilities.length > 0 && { abilities }),
    ...(against && { against }),
  }) satisfies Mechanic;

/** One effect per choice, each named after the spell and the choice. */
const chosen = (
  spell: string,
  choices: readonly string[],
  make: (choice: string) => Omit<OngoingEffect, "name" | "choice">,
): OngoingEffect[] =>
  choices.map((choice) => ({ name: `${spell} (${choice})`, choice, ...make(choice) }));

const one = (spell: string, rest: Omit<OngoingEffect, "name">): OngoingEffect[] => [
  { name: spell, ...rest },
];

const GAINED_RESISTANCES = ["acid", "cold", "fire", "lightning", "poison"];

const ARMOR_AND_WEAPONS: Mechanic = {
  kind: "proficiency",
  savingThrows: ["str", "con"],
  armor: ["light", "medium", "heavy", "shield"],
  weapons: ["simple", "martial"],
};

const hasteActions = (attack: string, object: string) => ({
  kind: "turn" as const,
  limitedAction: {
    only: [attack, "Dash", "Disengage", "Hide", object],
    unless: "hasteAnyAction" as const,
  },
});

const haste = (
  attack: string,
  object: string,
  after: NonNullable<OngoingEffect["after"]>,
): OngoingEffect[] =>
  one("Haste", {
    rounds: 10,
    after,
    mechanics: [
      armorClass(2),
      { kind: "speed", double: true },
      savesAdvantage(undefined, "dex"),
      hasteActions(attack, object),
    ],
  });

const RECORDS: SpellRecord[] = [
  {
    spell: "Shield",
    sources: BOTH,
    effects: one("Shield", { rounds: 1, mechanics: [armorClass(5)] }),
  },
  {
    spell: "Shield of Faith",
    sources: BOTH,
    effects: one("Shield of Faith", { rounds: 100, mechanics: [armorClass(2)] }),
  },
  {
    spell: "Mage Armor",
    sources: BOTH,
    effects: one("Mage Armor", {
      rounds: 4800,
      lasts: "long",
      mechanics: [{ kind: "unarmoredBase", value: 3 }],
    }),
  },
  {
    spell: "Barkskin",
    sources: ["PHB"],
    effects: one("Barkskin", { rounds: 600, mechanics: [{ kind: "armorClass", minimum: 16 }] }),
  },
  {
    spell: "Barkskin",
    sources: ["XPHB"],
    effects: one("Barkskin", { rounds: 600, mechanics: [{ kind: "armorClass", minimum: 17 }] }),
  },
  {
    spell: "Bless",
    sources: BOTH,
    effects: one("Bless", {
      rounds: 10,
      mechanics: [
        { kind: "attack", dice: "1d4", option: "any attack roll" },
        { kind: "roll", roll: "save", dice: "1d4", against: "any saving throw" },
      ],
    }),
  },
  {
    spell: "Haste",
    sources: ["PHB"],
    effects: haste("Attack (one weapon attack only)", "Use an Object", {
      custom: ["Haste lethargy: can't move or act until after its next turn"],
    }),
  },
  {
    spell: "Haste",
    sources: ["XPHB"],
    effects: haste("Attack (one attack only)", "Utilize", {
      conditions: [{ name: "Incapacitated", source: "XPHB" }],
      custom: ["Haste lethargy: Speed 0 until the end of its next turn"],
    }),
  },
  {
    spell: "Longstrider",
    sources: BOTH,
    effects: one("Longstrider", { rounds: 600, mechanics: [{ kind: "speed", bonus: 10 }] }),
  },
  {
    spell: "Enlarge/Reduce",
    sources: BOTH,
    effects: chosen("Enlarge/Reduce", ["Enlarge", "Reduce"], (choice) => ({
      rounds: 10,
      mechanics:
        choice === "Enlarge"
          ? [
              { kind: "size", change: 1 },
              { kind: "roll", roll: "check", abilities: ["str"], advantage: true },
              savesAdvantage(undefined, "str"),
              { kind: "extraDamage", dice: "1d4", unarmed: true },
            ]
          : [{ kind: "size", change: -1 }],
    })),
  },
  {
    spell: "Protection from Energy",
    sources: BOTH,
    effects: chosen("Protection from Energy", ELEMENTS, (type) => ({
      rounds: 600,
      mechanics: [resist(type)],
    })),
  },
  {
    spell: "Stoneskin",
    sources: BOTH,
    effects: one("Stoneskin", { rounds: 600, mechanics: [resist(...NONMAGICAL)] }),
  },
  {
    spell: "Fire Shield",
    sources: BOTH,
    effects: chosen("Fire Shield", ["warm shield", "chill shield"], (shield) => ({
      rounds: 100,
      mechanics: [resist(shield === "warm shield" ? "cold" : "fire")],
    })),
  },
  {
    spell: "Fly",
    sources: BOTH,
    effects: one("Fly", { rounds: 100, mechanics: [{ kind: "speed", fly: 60 }] }),
  },
  {
    spell: "Spider Climb",
    sources: BOTH,
    effects: one("Spider Climb (spell)", {
      rounds: 600,
      mechanics: [{ kind: "speed", equalToWalk: ["climb"] }],
    }),
  },
  {
    spell: "Foresight",
    sources: BOTH,
    effects: one("Foresight", {
      rounds: 4800,
      lasts: "long",
      mechanics: [
        { kind: "attack", advantage: true },
        { kind: "roll", roll: "check", advantage: true },
        savesAdvantage(undefined),
      ],
    }),
  },
  {
    spell: "Gaseous Form",
    sources: ["PHB"],
    effects: one("Gaseous Form", {
      rounds: 600,
      mechanics: [
        resist("nonmagical"),
        savesAdvantage(undefined, "str", "dex", "con"),
        { kind: "speed", fly: 10 },
      ],
    }),
  },
  {
    spell: "Gaseous Form",
    sources: ["XPHB"],
    effects: one("Gaseous Form", {
      rounds: 600,
      mechanics: [
        resist("bludgeoning", "piercing", "slashing"),
        { kind: "defense", conditionImmune: ["prone"] },
        savesAdvantage(undefined, "str", "dex", "con"),
        { kind: "speed", fly: 10 },
      ],
    }),
  },
  {
    spell: "Mind Blank",
    sources: BOTH,
    effects: one("Mind Blank", {
      rounds: 14400,
      lasts: "long",
      mechanics: [{ kind: "defense", immune: ["psychic"], conditionImmune: ["charmed"] }],
    }),
  },
  {
    spell: "Heroism",
    sources: BOTH,
    effects: one("Heroism", {
      rounds: 10,
      mechanics: [{ kind: "defense", conditionImmune: ["frightened"] }],
    }),
  },
  {
    spell: "Guidance",
    sources: ["PHB"],
    effects: one("Guidance", {
      rounds: 10,
      mechanics: [{ kind: "roll", roll: "check", dice: "1d4", against: "one ability check" }],
    }),
  },
  {
    spell: "Guidance",
    sources: ["XPHB"],
    effects: chosen("Guidance", SKILLS.map(title), (skill) => ({
      rounds: 10,
      mechanics: [
        {
          kind: "roll",
          roll: "check",
          skills: [skill.toLowerCase()],
          dice: "1d4",
          against: `any ${skill} check`,
        },
      ],
    })),
  },
  {
    spell: "Resistance",
    sources: ["PHB"],
    effects: one("Resistance", {
      rounds: 10,
      mechanics: [{ kind: "roll", roll: "save", dice: "1d4", against: "one saving throw" }],
    }),
  },
  {
    spell: "Enhance Ability",
    sources: ["PHB"],
    effects: chosen("Enhance Ability", Object.keys(BENEFICIARY), (choice) => ({
      rounds: 600,
      mechanics: [
        { kind: "roll", roll: "check", abilities: [BENEFICIARY[choice] ?? "str"], advantage: true },
      ],
    })),
  },
  {
    spell: "Enhance Ability",
    sources: ["XPHB"],
    effects: chosen(
      "Enhance Ability",
      ABILITIES.filter((ability) => ability !== "con").map((ability) => ABILITY_NAMES[ability]),
      (choice) => ({
        rounds: 600,
        mechanics: [
          {
            kind: "roll",
            roll: "check",
            abilities: [ABILITIES.find((ability) => ABILITY_NAMES[ability] === choice) ?? "str"],
            advantage: true,
          },
        ],
      }),
    ),
  },
  {
    spell: "Aura of Life",
    sources: BOTH,
    effects: one("Aura of Life", { rounds: 100, mechanics: [resist("necrotic")] }),
  },
  {
    spell: "Aura of Purity",
    sources: BOTH,
    effects: one("Aura of Purity", {
      rounds: 100,
      mechanics: [
        resist("poison"),
        savesAdvantage(
          "effects that cause blinded, charmed, deafened, frightened, paralyzed, poisoned or stunned",
        ),
      ],
    }),
  },
  {
    spell: "Circle of Power",
    sources: BOTH,
    effects: one("Circle of Power", {
      rounds: 100,
      mechanics: [savesAdvantage("spells and other magical effects")],
    }),
  },
  {
    spell: "Beacon of Hope",
    sources: BOTH,
    effects: one("Beacon of Hope", {
      rounds: 10,
      mechanics: [
        savesAdvantage(undefined, "wis"),
        { kind: "roll", roll: "deathSave", advantage: true },
      ],
    }),
  },
  {
    spell: "Pass without Trace",
    sources: BOTH,
    effects: one("Pass without Trace", {
      rounds: 600,
      mechanics: [{ kind: "roll", roll: "check", skills: ["stealth"], bonus: 10 }],
    }),
  },
  {
    spell: "Holy Aura",
    sources: BOTH,
    effects: one("Holy Aura", { rounds: 10, mechanics: [savesAdvantage(undefined)] }),
  },
  {
    spell: "Wind Walk",
    sources: BOTH,
    effects: one("Wind Walk", {
      rounds: 4800,
      lasts: "long",
      mechanics: [{ kind: "speed", fly: 300 }, resist(...NONMAGICAL)],
    }),
  },
  {
    spell: "Protection from Poison",
    sources: BOTH,
    effects: one("Protection from Poison", {
      rounds: 600,
      mechanics: [resist("poison"), savesAdvantage("being poisoned")],
    }),
  },
  {
    spell: "Intellect Fortress",
    sources: ["TCE"],
    effects: one("Intellect Fortress", {
      rounds: 600,
      mechanics: [resist("psychic"), savesAdvantage(undefined, "int", "wis", "cha")],
    }),
  },
  {
    spell: "Absorb Elements",
    sources: ["XGE"],
    effects: chosen("Absorb Elements", ELEMENTS, (type) => ({
      rounds: 1,
      mechanics: [resist(type)],
    })),
  },
  {
    spell: "Investiture of Flame",
    sources: ["XGE"],
    effects: one("Investiture of Flame", {
      rounds: 100,
      mechanics: [immune("fire"), resist("cold")],
    }),
  },
  {
    spell: "Investiture of Ice",
    sources: ["XGE"],
    effects: one("Investiture of Ice", {
      rounds: 100,
      mechanics: [immune("cold"), resist("fire")],
    }),
  },
  {
    spell: "Investiture of Stone",
    sources: ["XGE"],
    effects: one("Investiture of Stone", { rounds: 100, mechanics: [resist(...NONMAGICAL)] }),
  },
  {
    spell: "Investiture of Wind",
    sources: ["XGE"],
    effects: one("Investiture of Wind", { rounds: 100, mechanics: [{ kind: "speed", fly: 60 }] }),
  },
  {
    spell: "Invulnerability",
    sources: ["XGE"],
    effects: one("Invulnerability", { rounds: 100, mechanics: [immune(...DAMAGE_TYPES)] }),
  },
  {
    spell: "Primordial Ward",
    sources: ["XGE"],
    effects: one("Primordial Ward", { rounds: 10, mechanics: [resist(...ELEMENTS)] }),
  },
  {
    spell: "Shadow of Moil",
    sources: ["XGE"],
    effects: one("Shadow of Moil", { rounds: 10, mechanics: [resist("radiant")] }),
  },
  {
    spell: "Tenser's Transformation",
    sources: ["XGE"],
    effects: one("Tenser's Transformation", {
      rounds: 100,
      mechanics: [
        { kind: "attack", advantage: true },
        { kind: "extraDamage", dice: "2d12", type: "force" },
        { kind: "turn", attacks: 2 },
        ARMOR_AND_WEAPONS,
      ],
    }),
  },
  {
    spell: "Tasha's Otherworldly Guise",
    sources: ["TCE"],
    effects: chosen("Tasha's Otherworldly Guise", ["Lower Planes", "Upper Planes"], (planes) => ({
      rounds: 10,
      mechanics: [
        planes === "Lower Planes"
          ? { kind: "defense", immune: ["fire", "poison"], conditionImmune: ["poisoned"] }
          : { kind: "defense", immune: ["radiant", "necrotic"], conditionImmune: ["charmed"] },
        { kind: "speed", fly: 40 },
        armorClass(2),
        { kind: "turn", attacks: 2 },
      ],
    })),
  },
  {
    spell: "Guardian of Nature",
    sources: ["XGE"],
    effects: chosen("Guardian of Nature", ["Primal Beast", "Great Tree"], (form) => ({
      rounds: 10,
      mechanics:
        form === "Primal Beast"
          ? [
              { kind: "speed", bonus: 10 },
              { kind: "sense", name: "darkvision", range: 120 },
              { kind: "attack", advantage: true, ability: "str" },
              { kind: "extraDamage", dice: "1d6", type: "force", weapons: "melee" },
            ]
          : [
              savesAdvantage(undefined, "con"),
              { kind: "attack", advantage: true, ability: "dex" },
              { kind: "attack", advantage: true, ability: "wis" },
            ],
    })),
  },
  {
    spell: "Darkvision",
    sources: ["PHB"],
    effects: one("Darkvision (spell)", {
      rounds: 4800,
      lasts: "long",
      mechanics: [{ kind: "sense", name: "darkvision", range: 60 }],
    }),
  },
  {
    spell: "Darkvision",
    sources: ["XPHB"],
    effects: one("Darkvision (spell)", {
      rounds: 4800,
      lasts: "long",
      mechanics: [{ kind: "sense", name: "darkvision", range: 150 }],
    }),
  },
  {
    spell: "True Seeing",
    sources: BOTH,
    effects: one("True Seeing", {
      rounds: 600,
      mechanics: [{ kind: "sense", name: "truesight", range: 120 }],
    }),
  },
  {
    spell: "Divine Favor",
    sources: BOTH,
    effects: one("Divine Favor", {
      rounds: 10,
      mechanics: [{ kind: "extraDamage", dice: "1d4", type: "radiant" }],
    }),
  },
  {
    spell: "Gift of Alacrity",
    sources: ["EGW"],
    effects: one("Gift of Alacrity", {
      rounds: 4800,
      lasts: "long",
      mechanics: [
        { kind: "roll", roll: "initiative", dice: "1d8", against: "every initiative roll" },
      ],
    }),
  },
  {
    spell: "Kinetic Jaunt",
    sources: ["SCC"],
    effects: one("Kinetic Jaunt", { rounds: 10, mechanics: [{ kind: "speed", bonus: 10 }] }),
  },
  {
    spell: "Ashardalon's Stride",
    sources: ["FTD"],
    effects: one("Ashardalon's Stride", { rounds: 10, mechanics: [{ kind: "speed", bonus: 20 }] }),
  },
  {
    spell: "Draconic Transformation",
    sources: ["FTD"],
    effects: one("Draconic Transformation", {
      rounds: 10,
      mechanics: [
        { kind: "sense", name: "blindsight", range: 30 },
        { kind: "speed", fly: 60 },
      ],
    }),
  },
  {
    spell: "Fizban's Platinum Shield",
    sources: ["FTD"],
    effects: one("Fizban's Platinum Shield", {
      rounds: 10,
      mechanics: [resist(...GAINED_RESISTANCES)],
    }),
  },
  {
    spell: "Songal's Elemental Suffusion",
    sources: ["FRHoF"],
    effects: chosen("Songal's Elemental Suffusion", ELEMENTS, (type) => ({
      rounds: 10,
      mechanics: [resist(type), { kind: "speed", fly: 30 }],
    })),
  },
  {
    spell: "Elminster's Elusion",
    sources: ["FRHoF"],
    effects: one("Elminster's Elusion", {
      rounds: 100,
      mechanics: [savesAdvantage("spells and magical effects")],
    }),
  },
  {
    spell: "Death Armor",
    sources: ["FRHoF"],
    effects: one("Death Armor", {
      rounds: 600,
      mechanics: [{ kind: "roll", roll: "deathSave", advantage: true }],
    }),
  },
  {
    spell: "Fount of Moonlight",
    sources: ["XPHB"],
    effects: one("Fount of Moonlight", { rounds: 100, mechanics: [resist("radiant")] }),
  },
  {
    spell: "Alustriel's Mooncloak",
    sources: ["FRHoF"],
    effects: one("Alustriel's Mooncloak", {
      rounds: 10,
      mechanics: [resist("cold", "lightning", "radiant")],
    }),
  },
  {
    spell: "Motivational Speech",
    sources: ["AI"],
    effects: one("Motivational Speech", {
      rounds: 600,
      mechanics: [savesAdvantage(undefined, "wis")],
    }),
  },
  {
    spell: "Syluné's Viper",
    sources: ["FRHoF"],
    effects: one("Syluné's Viper", {
      rounds: 600,
      mechanics: [{ kind: "speed", equalToWalk: ["climb"] }],
    }),
  },
];

const key = (name: string, source: string) => `${name}|${source}`;

const BY_SPELL = new Map(
  RECORDS.flatMap(({ spell, sources, effects }) =>
    sources.map((source) => [key(spell, source), effects] as const),
  ),
);

const BY_EFFECT = new Map(
  RECORDS.flatMap(({ sources, effects }) =>
    sources.flatMap((source) =>
      effects.map((effect) => [key(effect.name, source), effect] as const),
    ),
  ),
);

/** The ongoing effects a cast of `spell` can start, none where nothing records one. */
export const spellOngoingEffects = (spell: { name: string; source?: string }): OngoingEffect[] =>
  spell.source === undefined ? [] : (BY_SPELL.get(key(spell.name, spell.source)) ?? []);

/** The recorded effect named `effect` that a cast of the spell `spell` started, or undefined where none is recorded. */
export const ongoingEffectOf = (
  spell: { name: string; source: string },
  effect: string,
): OngoingEffect | undefined => {
  const found = BY_EFFECT.get(key(effect, spell.source));
  return found && spellOngoingEffects(spell).includes(found) ? found : undefined;
};

/** The `(name, source)` of every spell that records an ongoing effect, for a check against the catalog. */
export const SPELLS_WITH_ONGOING_EFFECTS: readonly (readonly [string, string])[] = RECORDS.flatMap(
  ({ spell, sources }) => sources.map((source) => [spell, source] as const),
);

/** The name every ongoing effect goes by, for a check that none shares a feature's. */
export const ONGOING_EFFECT_NAMES: readonly string[] = RECORDS.flatMap(({ effects }) =>
  effects.map(({ name }) => name),
);
