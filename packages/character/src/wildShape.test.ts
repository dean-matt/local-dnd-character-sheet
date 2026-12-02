import { describe, expect, it } from "vitest";
import type { CharacterDefinition } from "./definition.ts";
import { definition } from "./test/vex.ts";
import { beastSpells, wildShapeLimits } from "./wildShape.ts";

const MOON = { name: "Circle of the Moon", source: "PHB" };

const druid = (count: number, source = "PHB", subclass?: typeof MOON): CharacterDefinition => ({
  ...definition,
  edition: "classic",
  feats: [],
  optionalFeatures: [],
  levels: Array.from({ length: count }, (_, index) => ({
    class: { name: "Druid", source },
    ...(index === 0 && subclass ? { subclass } : {}),
  })),
});

describe("wildShapeLimits", () => {
  it("reads the Beast Shapes table at the druid's level", () => {
    expect(wildShapeLimits(druid(4))).toEqual({ maxCr: 1 / 2, swim: true, fly: false });
  });

  it("raises the rating with Circle Forms and keeps the table's speed limits", () => {
    expect(wildShapeLimits(druid(6, "PHB", MOON))).toEqual({ maxCr: 2, swim: true, fly: false });
  });

  it("allows nothing before Wild Shape, or for a 2024 druid", () => {
    expect(wildShapeLimits(druid(1))).toBeNull();
    expect(wildShapeLimits(druid(4, "XPHB"))).toBeNull();
  });
});

describe("beastSpells", () => {
  it("reads the edition of the Beast Spells a level 18 druid holds", () => {
    expect(beastSpells(druid(18))).toBe("classic");
    expect(beastSpells(druid(18, "XPHB"))).toBe("one");
  });

  it("holds none below level 18", () => {
    expect(beastSpells(druid(17))).toBeNull();
    expect(beastSpells(druid(17, "XPHB"))).toBeNull();
  });
});
