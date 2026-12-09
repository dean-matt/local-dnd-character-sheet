import { describe, expect, it } from "vitest";
import type { CharacterDerived } from "./characterDerived.ts";
import type { CharacterDefinition } from "./definition.ts";
import { FEATURE_MECHANICS } from "./featureMechanicRecords.ts";
import { SUBCLASS_NAMES } from "./heldFeatures.ts";
import { refreshedState, refreshes, refreshWords } from "./refresh.ts";
import { type CharacterState, defaultCharacterState, featureUsesSpent } from "./state.ts";
import { definition } from "./test/vex.ts";

type Refresh = CharacterDerived["refreshes"][number];
type Sheet = Parameters<typeof refreshedState>[0];

const classOf = (className: string, count: number, short?: string): CharacterDefinition => {
  const [name = "", source = ""] = (short && SUBCLASS_NAMES.get(`${short}|XPHB`))?.split("|") ?? [];
  return {
    ...definition,
    edition: "one",
    feats: [],
    optionalFeatures: [],
    levels: Array.from({ length: count }, (_, index) => ({
      class: { name: className, source: "XPHB" },
      ...(index === 0 && short ? { subclass: { name, source } } : {}),
    })),
  };
};

const total = (value: number) => ({ computed: value, manual: null, terms: [] });
const use = (name: string, key: string, count = 1) => ({
  feature: { name, source: "XPHB" },
  origin: "subclass" as const,
  level: 3,
  key,
  count,
  reset: "long" as const,
});

const sheet = (patch: Partial<Sheet>): Sheet => ({
  hitDice: [],
  spellSlots: [],
  pactSlots: null,
  classResources: [],
  limitedUses: [],
  ...patch,
});

const state = (patch: Partial<CharacterState>): CharacterState => ({
  ...defaultCharacterState(),
  ...patch,
});

const refreshOf = (holder: CharacterDefinition, name: string) =>
  refreshes(holder).find(({ feature }) => feature.name === name) as Refresh;

describe("refreshes", () => {
  it.each<[string, string, number, string, Refresh["spends"]]>([
    ["Fighter", "Psi Warrior", 15, "Bulwark of Force", { pool: "energy_die_number", count: 1 }],
    ["Rogue", "Soulknife", 13, "Psychic Veil", { pool: "energy_die_number", count: 1 }],
    ["Sorcerer", "Aberrant", 18, "Warping Implosion", { pool: "sorcery_points", count: 5 }],
    ["Sorcerer", "Draconic", 14, "Dragon Wings", { pool: "sorcery_points", count: 3 }],
    ["Bard", "Glamour", 3, "Beguiling Magic", { feature: "Bardic Inspiration" }],
    ["Paladin", "Ancients", 20, "Elder Champion", { slot: 5 }],
    ["Paladin", "Vengeance", 20, "Avenging Angel", { slot: 5 }],
    ["Paladin", "Glory", 20, "Living Legend", { slot: 5 }],
    ["Sorcerer", "Clockwork", 18, "Clockwork Cavalcade", { pool: "sorcery_points", count: 7 }],
    ["Barbarian", "Zealot", 10, "Zealous Presence", { pool: "rages", count: 1 }],
    ["Barbarian", "Berserker", 14, "Intimidating Presence", { pool: "rages", count: 1 }],
    ["Fighter", "Psi Warrior", 3, "Telekinetic Movement", { pool: "energy_die_number", count: 1 }],
    ["Fighter", "Psi Warrior", 7, "Psi-Powered Leap", { pool: "energy_die_number", count: 1 }],
    ["Fighter", "Psi Warrior", 18, "Telekinetic Master", { pool: "energy_die_number", count: 1 }],
    ["Rogue", "Soulknife", 17, "Rend Mind", { pool: "energy_die_number", count: 3 }],
    ["Paladin", "Devotion", 20, "Holy Nimbus", { slot: 5 }],
    ["Warlock", "Archfey", 10, "Beguiling Defenses", { pact: true }],
    ["Warlock", "Fiend", 14, "Hurl Through Hell", { pact: true }],
    ["Warlock", "Great Old One", 6, "Clairvoyant Combatant", { pact: true }],
  ])("records what %s %s %i %s spends to restore its use", (cls, sub, level, name, spends) => {
    expect(refreshOf(classOf(cls, level, sub), name)).toMatchObject({ spends });
    expect(
      refreshes(classOf(cls, level - 1, sub)).map(({ feature }) => feature.name),
    ).not.toContain(name);
  });

  it("leaves a feature whose restore costs nothing without a refresh", () => {
    const records = FEATURE_MECHANICS.filter(({ ref }) => ref.name === "Unbreakable Majesty");
    expect(records.flatMap(({ mechanics = [] }) => mechanics)).toContainEqual({
      kind: "uses",
      count: 1,
      reset: "short",
    });
    expect(refreshes(classOf("Bard", 14, "Glamour")).map(({ feature }) => feature.name)).toEqual([
      "Beguiling Magic",
    ]);
  });
});

describe("refreshedState", () => {
  const veil: Refresh = {
    feature: { name: "Psychic Veil", source: "XPHB" },
    usesKey: "veil",
    class: { name: "Rogue", source: "XPHB" },
    spends: { pool: "energy_die_number", count: 1 },
  };
  const dice = (maximum: number) =>
    [
      {
        class: { name: "Rogue", source: "XPHB" },
        key: "energy_die_number",
        maximum: total(maximum),
        resets: "long",
      },
    ] as CharacterDerived["classResources"];

  it("restores the use and spends the die together", () => {
    const derived = sheet({
      limitedUses: [use("Psychic Veil", "veil")],
      classResources: dice(4),
    });
    const after = refreshedState(
      derived,
      state({ featureUses: [{ key: "veil", expended: 1 }] }),
      veil,
    );
    expect("state" in after && featureUsesSpent(after.state, "veil", 1)).toBe(0);
    expect("state" in after && after.state.classResources[0]?.expended).toBe(1);
  });

  it("refuses with no die left, and with no use spent", () => {
    const derived = sheet({
      limitedUses: [use("Psychic Veil", "veil")],
      classResources: dice(4),
    });
    const spentDice = state({
      featureUses: [{ key: "veil", expended: 1 }],
      classResources: [
        {
          class: { name: "Rogue", source: "XPHB" },
          key: "energy_die_number",
          maximum: 4,
          expended: 4,
        },
      ],
    });
    expect(refreshedState(derived, spentDice, veil)).toEqual({
      refused: "Energy die number: 0 left, 1 needed",
    });
    expect(refreshedState(derived, state({}), veil)).toEqual({ refused: "Nothing is expended" });
  });

  it("spends the lowest slot of the level a restore needs", () => {
    const champion: Refresh = {
      feature: { name: "Elder Champion", source: "XPHB" },
      usesKey: "champion",
      spends: { slot: 3 },
    };
    const derived = sheet({
      limitedUses: [use("Elder Champion", "champion")],
      spellSlots: [1, 2, 3, 4].map((level) => ({ level, total: total(2) })),
    });
    const held = state({ featureUses: [{ key: "champion", expended: 1 }] });
    const after = refreshedState(derived, held, champion);
    expect("state" in after && after.state.spellSlots.find(({ level }) => level === 3)).toEqual({
      level: 3,
      total: 2,
      expended: 1,
    });
    expect(
      refreshedState(
        sheet({ ...derived, spellSlots: [{ level: 2, total: total(3) }] }),
        held,
        champion,
      ),
    ).toEqual({ refused: "No level 3+ slot left" });
  });

  it("spends a use of another feature, or the pact slot", () => {
    const magic: Refresh = {
      feature: { name: "Beguiling Magic", source: "XPHB" },
      usesKey: "magic",
      spends: { feature: "Bardic Inspiration" },
    };
    const derived = sheet({
      limitedUses: [use("Beguiling Magic", "magic"), use("Bardic Inspiration", "bardic", 3)],
      pactSlots: { level: 5, total: total(2) },
    });
    const held = state({
      featureUses: [
        { key: "magic", expended: 1 },
        { key: "bardic", expended: 3 },
      ],
    });
    expect(refreshedState(derived, held, magic)).toEqual({
      refused: "No use of Bardic Inspiration left",
    });
    const defenses: Refresh = {
      feature: { name: "Beguiling Magic", source: "XPHB" },
      usesKey: "magic",
      spends: { pact: true },
    };
    const after = refreshedState(derived, held, defenses);
    expect("state" in after && after.state.pactSlots?.expended).toBe(1);
    expect(refreshedState(sheet({ ...derived, pactSlots: null }), held, defenses)).toEqual({
      refused: "No pact slot left",
    });
  });
  it("restores the uses of its own feature, not of another of the same name", () => {
    const twin = (usesKey: string): Refresh => ({
      feature: { name: "Keen Senses", source: "XPHB" },
      usesKey,
      spends: { pact: true },
    });
    const derived = sheet({
      limitedUses: [use("Keen Senses", "race"), use("Keen Senses", "subrace")],
      pactSlots: { level: 5, total: total(2) },
    });
    const held = state({
      featureUses: [
        { key: "race", expended: 1 },
        { key: "subrace", expended: 1 },
      ],
    });
    const after = refreshedState(derived, held, twin("subrace"));
    expect("state" in after && after.state.featureUses).toEqual([
      { key: "race", expended: 1 },
      { key: "subrace", expended: 0 },
    ]);
  });
});

describe("refreshWords", () => {
  it("names what a restore spends", () => {
    expect(refreshWords({ spends: { pool: "sorcery_points", count: 5 } })).toBe("5 sorcery points");
    expect(refreshWords({ spends: { pool: "energy_die_number", count: 1 } })).toBe(
      "a Psionic Energy Die",
    );
    expect(refreshWords({ spends: { pool: "energy_die_number", count: 3 } })).toBe(
      "3 Psionic Energy Dice",
    );
    expect(refreshWords({ spends: { pool: "rages", count: 1 } })).toBe("a use of Rage");
    expect(refreshWords({ spends: { slot: 5 } })).toBe("a level 5+ spell slot");
    expect(refreshWords({ spends: { pact: true } })).toBe("a pact slot");
    expect(refreshWords({ spends: { feature: "Bardic Inspiration" } })).toBe(
      "a use of Bardic Inspiration",
    );
  });
});
