import { describe, expect, it } from "vitest";
import type { CharacterDefinition } from "./definition.ts";
import {
  type CompanionSheet,
  featureBeastCompanions,
  featureCompanions,
} from "./featureCompanions.ts";
import { definition } from "./test/vex.ts";

const attack = (computed: number) => ({ computed, manual: null, terms: [] });

const SHEET: CompanionSheet = {
  modifier: (ability) => (ability === "int" ? 3 : 1),
  attackBonus: (className) => (className === "Ranger" ? undefined : attack(6)),
};

const levelsOf = (
  [className, classSource]: [string, string],
  count: number,
  subclass: { name: string; source: string },
): CharacterDefinition => ({
  ...definition,
  edition: "classic",
  feats: [],
  optionalFeatures: [],
  levels: Array.from({ length: count }, (_, index) => ({
    class: { name: className, source: classSource },
    ...(index === 0 ? { subclass } : {}),
  })),
});

describe("featureCompanions", () => {
  it("scales the Steel Defender's hit points with Intelligence and artificer level", () => {
    const smith = levelsOf(["Artificer", "TCE"], 5, { name: "Battle Smith", source: "TCE" });
    expect(featureCompanions(smith, SHEET)).toEqual([
      {
        feature: expect.objectContaining({ name: "Steel Defender", className: "Artificer" }),
        attackBonus: attack(6),
        creatures: [
          {
            ref: { name: "Steel Defender", source: "TCE" },
            hitPoints: {
              computed: 30,
              manual: null,
              terms: [
                { label: "Base", value: 2 },
                { label: "Intelligence", value: 3 },
                { label: "5 per class level", value: 25 },
              ],
            },
            hitDice: "5d8",
          },
        ],
      },
    ]);
  });

  it("gives the Wildfire Spirit hit points and no Hit Dice", () => {
    const druid = levelsOf(["Druid", "PHB"], 2, { name: "Circle of Wildfire", source: "TCE" });
    const [spirit] = featureCompanions(druid, SHEET);
    expect(spirit?.creatures).toEqual([
      {
        ref: { name: "Wildfire Spirit", source: "TCE" },
        hitPoints: expect.objectContaining({ computed: 15 }),
      },
    ]);
  });

  it("raises the Steel Defender's armor class by 2 from artificer level 15", () => {
    const at = (count: number) =>
      featureCompanions(
        levelsOf(["Artificer", "TCE"], count, { name: "Battle Smith", source: "TCE" }),
        SHEET,
      )[0]?.creatures[0]?.armorClassBonus;
    expect(at(14)).toBeUndefined();
    expect(at(15)).toBe(2);
  });

  it("counts only levels in the feature's class when multiclassed", () => {
    const druid = levelsOf(["Druid", "PHB"], 2, { name: "Circle of Wildfire", source: "TCE" });
    const multiclass: CharacterDefinition = {
      ...druid,
      levels: [
        ...druid.levels,
        ...Array.from({ length: 3 }, () => ({ class: { name: "Fighter", source: "PHB" } })),
      ],
    };
    const [spirit] = featureCompanions(multiclass, SHEET);
    expect(spirit?.creatures[0]?.hitPoints.computed).toBe(15);
  });

  it("grants Primal Companion only under the optional class features house rule", () => {
    const ranger = levelsOf(["Ranger", "PHB"], 7, { name: "Beast Master", source: "PHB" });
    expect(featureCompanions(ranger, SHEET)).toEqual([]);
  });

  it("offers a Medium or smaller beast of rating 1/4 or lower for Ranger's Companion, with at least four hit points per ranger level", () => {
    const ranger = levelsOf(["Ranger", "PHB"], 5, { name: "Beast Master", source: "PHB" });
    expect(featureBeastCompanions(ranger)).toEqual([
      {
        feature: expect.objectContaining({ name: "Ranger's Companion", className: "Ranger" }),
        maxCr: 0.25,
        maxSize: "medium",
        minimumHitPoints: {
          computed: 20,
          manual: null,
          terms: [{ label: "4 per class level", value: 20 }],
        },
      },
    ]);
    expect(featureCompanions(ranger, SHEET)).toEqual([]);
  });

  it("offers each Primal Companion beast, and no attack bonus where the class casts none", () => {
    const ranger = {
      ...levelsOf(["Ranger", "PHB"], 7, { name: "Beast Master", source: "PHB" }),
      houseRules: { optionalClassFeatures: true },
    };
    const [companion] = featureCompanions(ranger, SHEET);
    expect(companion?.attackBonus).toBeNull();
    expect(
      companion?.creatures.map(({ ref, hitPoints, hitDice }) => [
        ref.name,
        hitPoints.computed,
        hitDice,
      ]),
    ).toEqual([
      ["Beast of the Land", 40, "7d8"],
      ["Beast of the Sea", 40, "7d8"],
      ["Beast of the Sky", 32, "7d6"],
    ]);
  });

  it("offers each 2024 Primal Companion beast with no house rule, its hit points by ranger level", () => {
    const ranger = levelsOf(["Ranger", "XPHB"], 5, { name: "Beast Master", source: "XPHB" });
    const [companion] = featureCompanions(ranger, SHEET);
    expect(companion?.feature).toMatchObject({ name: "Primal Companion", source: "XPHB" });
    expect(
      companion?.creatures.map(({ ref, hitPoints, hitDice }) => [
        `${ref.name}|${ref.source}`,
        hitPoints.computed,
        hitDice,
      ]),
    ).toEqual([
      ["Beast of the Land|XPHB", 30, "5d8"],
      ["Beast of the Sea|XPHB", 30, "5d8"],
      ["Beast of the Sky|XPHB", 24, "5d6"],
    ]);
  });

  it("gives the 2024 Steel Defender and Reanimated Companion hit points with no Intelligence", () => {
    const at = (subclass: { name: string; source: string }) =>
      featureCompanions(levelsOf(["Artificer", "EFA"], 3, subclass), SHEET)[0]?.creatures;
    expect(at({ name: "Battle Smith", source: "EFA" })).toEqual([
      {
        ref: { name: "Steel Defender", source: "EFA" },
        hitPoints: expect.objectContaining({ computed: 20 }),
        hitDice: "3d8",
      },
    ]);
    expect(at({ name: "Reanimator", source: "RHW" })).toEqual([
      {
        ref: { name: "Reanimated Companion", source: "RHW" },
        hitPoints: expect.objectContaining({ computed: 20 }),
        hitDice: "3d8",
      },
    ]);
  });

  it("grants no companion below the feature's level", () => {
    const smith = levelsOf(["Artificer", "TCE"], 2, { name: "Battle Smith", source: "TCE" });
    expect(featureCompanions(smith, SHEET)).toEqual([]);
  });
});
