import { describe, expect, it } from "vitest";
import type { CharacterDefinition } from "./definition.ts";
import { FEATURE_MECHANICS } from "./featureMechanicRecords.ts";
import { featureRestores, type RestoreSheet } from "./featureRestores.ts";
import { SUBCLASS_NAMES } from "./heldFeatures.ts";
import { definition } from "./test/vex.ts";

const classOf = (className: string, count: number, short: string): CharacterDefinition => {
  const [name = "", source = ""] = SUBCLASS_NAMES.get(`${short}|XPHB`)?.split("|") ?? [];
  return {
    ...definition,
    edition: "one",
    feats: [],
    optionalFeatures: [],
    levels: Array.from({ length: count }, (_, index) => ({
      class: { name: className, source: "XPHB" },
      ...(index === 0 ? { subclass: { name, source } } : {}),
    })),
  };
};

const sheet: RestoreSheet = {
  column: (key) => (key === "martial_arts" ? "1d8" : undefined),
  die: () => undefined,
  modifier: (ability) => ({ str: 0, dex: 2, con: 1, int: 0, wis: 3, cha: 4 })[ability],
  proficiency: 3,
  hitPointMaximum: 61,
};

const restoreOf = (holder: CharacterDefinition, name: string) =>
  featureRestores(holder, sheet).filter(({ feature }) => feature.name === name);

describe("the 2024 Player's Handbook heal and tempHp features", () => {
  it.each<[string, string, number, string, "heal" | "tempHp", string | null, number, boolean]>([
    ["Cleric", "Trickery", 17, "Improved Duplicity", "heal", null, 17, false],
    ["Paladin", "Ancients", 15, "Undying Sentinel", "heal", null, 45, false],
    ["Paladin", "Ancients", 20, "Elder Champion", "heal", null, 10, false],
    ["Monk", "Mercy", 3, "Hand of Healing", "heal", "1d8", 3, false],
    ["Warlock", "Celestial", 14, "Searing Vengeance", "heal", null, 30, false],
    ["Warlock", "Celestial", 10, "Celestial Resilience", "tempHp", null, 14, false],
    ["Druid", "Moon", 3, "Circle Forms", "tempHp", null, 9, false],
    ["Cleric", "Light", 6, "Improved Warding Flare", "tempHp", "2d6", 3, true],
    ["Barbarian", "World Tree", 3, "Vitality of the Tree", "tempHp", null, 3, false],
  ])("restores for %s %s level %i %s", (cls, sub, level, name, kind, dice, bonus, others) => {
    expect(restoreOf(classOf(cls, level, sub), name)).toMatchObject([
      { kind, dice, bonus, others },
    ]);
    expect(restoreOf(classOf(cls, level - 1, sub), name)).toEqual([]);
  });

  it("heals three times the Paladin level where the classic namesake heals 1", () => {
    const records = FEATURE_MECHANICS.filter(
      ({ ref }) =>
        ref.name === "Undying Sentinel" && "classSource" in ref && ref.classSource === ref.source,
    );
    expect(records.map(({ ref }) => ref.source)).toEqual(["PHB", "XPHB"]);
    expect(records[0]?.mechanics).toContainEqual({ kind: "heal", bonus: [1] });
    expect(records[1]?.mechanics).toContainEqual({ kind: "heal", bonus: ["level"], times: 3 });
  });

  it("scales the Aasimar's Healing Hands to the d4s of the Proficiency Bonus", () => {
    const hands = FEATURE_MECHANICS.find(
      ({ ref, races }) => ref.name === "Healing Hands" && races?.includes("Aasimar|XPHB"),
    );
    expect(hands?.mechanics?.[0]).toMatchObject({
      kind: "heal",
      dice: "2d4",
      others: true,
      scales: [
        { level: 5, dice: "3d4" },
        { level: 9, dice: "4d4" },
        { level: 13, dice: "5d4" },
        { level: 17, dice: "6d4" },
      ],
    });
    expect(hands?.mechanics).toContainEqual({ kind: "uses", count: 1, reset: "long" });
  });

  it("gives the Orc's Adrenaline Rush the Proficiency Bonus, restored by a short rest", () => {
    const rush = FEATURE_MECHANICS.find(
      ({ ref, races }) => ref.name === "Adrenaline Rush" && races?.includes("Orc|XPHB"),
    );
    expect(rush?.mechanics).toEqual(
      expect.arrayContaining([
        { kind: "uses", count: "proficiency", reset: "short" },
        { kind: "tempHp", bonus: ["proficiency"] },
      ]),
    );
  });

  it.each(["Boon of Fortitude", "Boon of Recovery", "Healer", "Inspiring Leader", "Rally"])(
    "marks %s narrative",
    (name) => {
      const records = FEATURE_MECHANICS.filter(
        ({ ref }) => ref.name === name && ref.source === "XPHB",
      );
      expect(records.map(({ narrative }) => narrative)).toEqual([true]);
    },
  );
});
