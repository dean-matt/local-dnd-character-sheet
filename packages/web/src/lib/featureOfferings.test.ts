import { describe, expect, it } from "vitest";
import { featureOfferings, featurePickings, levelUpPickings } from "./featureOfferings.ts";

const feature = (name: string, offeredBy?: string, choose?: number) =>
  ({
    name,
    source: "TCE",
    level: 3,
    json: {},
    ...(choose && { choose }),
    ...(offeredBy && { offeredBy: { name: offeredBy, source: "TCE" } }),
  }) as never;

describe("featureOfferings", () => {
  it("offers each armor model, and none of the features a model lists", () => {
    const owner = {
      className: "Artificer",
      classSource: "TCE",
      subclass: { shortName: "Armorer", source: "TCE" },
    };
    const features = [
      feature("Armor Model", undefined, 1),
      feature("Guardian", "Armor Model"),
      feature("Infiltrator", "Armor Model"),
      feature("Thunder Gauntlets", "Guardian"),
      feature("Powered Steps", "Infiltrator"),
    ];

    expect(featureOfferings(features, owner)).toEqual([
      {
        feature: { ...owner, name: "Armor Model", source: "TCE", level: 3 },
        options: [
          { name: "Guardian", source: "TCE" },
          { name: "Infiltrator", source: "TCE" },
        ],
      },
    ]);
  });
});

describe("featurePickings", () => {
  const owner = { className: "Bard", classSource: "PHB" };
  const expertise = { name: "Expertise", source: "PHB", level: 3 } as never;
  const printed = { level: 3, houseRules: undefined };

  it("offers the picks a homebrew effect rules in place of the recorded ones", () => {
    const effects = new Map([
      ["Expertise|PHB", [{ kind: "pick" as const, fields: ["expertise" as const], count: 4 }]],
    ]);
    expect(featurePickings([expertise], owner, printed)[0]?.offers).toEqual([
      { fields: ["expertise"], count: 2, from: null },
    ]);
    expect(featurePickings([expertise], owner, printed, effects)[0]?.offers).toEqual([
      { fields: ["expertise"], count: 4, from: null },
    ]);
  });

  it("offers Iron Mind's pick only to a character proficient in Wisdom saves", () => {
    const stalker = { className: "Ranger", classSource: "XPHB" };
    const ironMind = { name: "Iron Mind", source: "XPHB", level: 7 } as never;
    const offered = (held: readonly ("wis" | "str")[]) =>
      featurePickings(
        [ironMind],
        { ...stalker, subclass: { shortName: "Gloom Stalker", source: "XPHB" } },
        { level: 7, houseRules: undefined },
        undefined,
        held,
      ).length;
    expect(offered(["wis"])).toBe(1);
    expect(offered(["str"])).toBe(0);
  });

  it("offers Primal Knowledge's skill only under the optional class features rule, and a second from level 10", () => {
    const barbarian = { className: "Barbarian", classSource: "PHB" };
    const primal = { name: "Primal Knowledge", source: "TCE", level: 3 } as never;
    const offers = (level: number, optionalClassFeatures?: boolean) =>
      featurePickings([primal], barbarian, {
        level,
        houseRules: optionalClassFeatures === undefined ? undefined : { optionalClassFeatures },
      })[0]?.offers;
    expect(offers(3)).toBeUndefined();
    expect(offers(3, false)).toBeUndefined();
    expect(offers(3, true)).toEqual([expect.objectContaining({ fields: ["skills"], count: 1 })]);
    expect(offers(10, true)).toEqual([expect.objectContaining({ count: 2 })]);
  });
});

describe("levelUpPickings", () => {
  const monk = {
    className: "Monk",
    classSource: "PHB",
    subclass: { shortName: "Kensei", source: "XGE" },
  };
  const path = { name: "Path of the Kensei", source: "XGE", level: 3 } as never;
  const asked = (level: number, from: number) =>
    levelUpPickings([path], monk, from, { level, houseRules: undefined }).map(
      ({ offers }) => offers.length,
    );

  it("asks for a feature's picks at the level it arrives, and again where they grow", () => {
    expect(asked(3, 3)).toEqual([3]);
    expect(asked(5, 5)).toEqual([]);
    expect(asked(6, 6)).toEqual([4]);
    expect(asked(11, 11)).toEqual([4]);
  });
});
