import { describe, expect, it } from "vitest";
import type { CharacterDefinition } from "./definition.ts";
import { FEATURE_MECHANICS } from "./featureMechanicRecords.ts";
import { classFeatureGrantor, featureSpellPicks, homebrewSpellPicks } from "./featureSpellPicks.ts";
import { tableCountedPicks } from "./heldFeatures.ts";
import { definition } from "./test/vex.ts";

const BARD = { name: "Bard", source: "PHB" };
const WARLOCK = { name: "Warlock", source: "PHB" };

const holding = (extra: Partial<CharacterDefinition>): CharacterDefinition => ({
  ...definition,
  feats: [],
  optionalFeatures: [],
  ...extra,
});

const levels = (owner: { name: string; source: string }, count: number) =>
  Array.from({ length: count }, () => ({ class: owner }));

describe("featureSpellPicks", () => {
  it("offers a Warlock's Mystic Arcanum for each level it has reached", () => {
    const names = (count: number) =>
      featureSpellPicks(holding({ levels: levels(WARLOCK, count) })).map(
        ({ feature }) => feature.name,
      );

    expect(names(10)).toEqual([]);
    expect(names(13)).toEqual(["Mystic Arcanum (6th level)", "Mystic Arcanum (7th level)"]);
  });

  it("offers a 2024 Warlock's Mystic Arcanum a spell of each level it has reached", () => {
    const offered = featureSpellPicks(
      holding({ levels: levels({ name: "Warlock", source: "XPHB" }, 15) }),
    ).filter(({ feature }) => feature.name === "Mystic Arcanum");

    expect(offered.map(({ feature, picks }) => [feature.level, picks])).toEqual([
      [11, [{ count: 1, level: 6, from: "Warlock" }]],
      [13, [{ count: 1, level: 7, from: "Warlock" }]],
      [15, [{ count: 1, level: 8, from: "Warlock" }]],
    ]);
  });

  it("offers each Magical Secrets of a Bard as its own row", () => {
    const rows = featureSpellPicks(holding({ levels: levels(BARD, 14) })).filter(
      ({ feature }) => feature.name === "Magical Secrets",
    );

    expect(rows.map(({ feature }) => feature.level)).toEqual([10, 14]);
    expect(rows[0]?.picks).toEqual([{ count: 2, from: "any", counted: true }]);
  });

  it("offers a subclass feature only to the subclass", () => {
    const lore = featureSpellPicks(
      holding({
        levels: [
          ...levels(BARD, 2),
          { class: BARD, subclass: { name: "College of Lore", source: "PHB" } },
          ...levels(BARD, 3),
        ],
      }),
    );

    expect(lore.map(({ feature }) => feature.name)).toContain("Additional Magical Secrets");
    expect(
      featureSpellPicks(holding({ levels: levels(BARD, 6) })).map(({ feature }) => feature.name),
    ).not.toContain("Additional Magical Secrets");
  });
});

describe("homebrewSpellPicks", () => {
  it("leaves a catalog feature's picks to featureSpellPicks", () => {
    const held = holding({ levels: levels(BARD, 14) });

    expect(featureSpellPicks(held).length).toBeGreaterThan(0);
    expect(homebrewSpellPicks(held)).toEqual([]);
  });
});

describe("Arcane Archer Lore", () => {
  it("records the spells its cantrip blocks grant", () => {
    const lore = FEATURE_MECHANICS.find(
      ({ ref }) => ref.name === "Arcane Archer Lore" && ref.source === "XGE",
    );
    expect(lore?.mechanics).toContainEqual({ kind: "spells" });
  });
});

describe("classFeatureGrantor", () => {
  it("names the class, level and subclass a feature is recorded under", () => {
    expect(
      classFeatureGrantor({
        name: "Additional Magical Secrets",
        source: "PHB",
        className: "Bard",
        classSource: "PHB",
        subclass: { shortName: "Lore", source: "PHB" },
        level: 6,
      }),
    ).toEqual({
      kind: "classFeature",
      ref: { name: "Additional Magical Secrets", source: "PHB" },
      class: BARD,
      level: 6,
      subclass: { shortName: "Lore", source: "PHB" },
    });
  });
});

describe("tableCountedPicks", () => {
  it("counts the Magical Secrets a Bard's table holds among its spells known, level by level", () => {
    const counted = (level: number) => tableCountedPicks(BARD, level);
    expect([9, 10, 13, 14, 17, 18].map(counted)).toEqual([0, 2, 2, 4, 4, 6]);
  });

  it("leaves out a pick the table does not hold, and another class's", () => {
    expect(tableCountedPicks(WARLOCK, 20)).toBe(0);
    expect(tableCountedPicks({ name: "Bard", source: "XPHB" }, 20)).toBe(0);
  });
});
