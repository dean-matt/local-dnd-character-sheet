import type { CharacterDefinition } from "@dnd/character";
import { describe, expect, it } from "vitest";
import { featureMover, givesWeaponMastery } from "./featureMover.ts";

/** The mover reads only a definition's levels. */
const rogue = (source: string) =>
  ({ levels: [{ class: { name: "Rogue", source } }] }) as unknown as CharacterDefinition;

const classic = {
  name: "Rogue",
  source: "PHB",
  classFeatures: ["Expertise|Rogue||1", "Sneak Attack|Rogue||1", "Expertise|Rogue||6"],
};
const one = {
  name: "Rogue",
  source: "XPHB",
  classFeatures: [
    "Expertise|Rogue|XPHB|1",
    "Weapon Mastery|Rogue|XPHB|1",
    { classFeature: "Expertise|Rogue|XPHB|6" },
  ],
};

describe("featureMover", () => {
  const move = featureMover(rogue("PHB"), rogue("XPHB"), [classic], [one]);
  const key = { name: "Expertise", source: "PHB", className: "Rogue", classSource: "PHB" };

  it("finds the feature of the same name at the same place under the new class", () => {
    expect(move({ ...key, level: 6 })).toEqual({
      name: "Expertise",
      source: "XPHB",
      className: "Rogue",
      classSource: "XPHB",
      level: 6,
    });
  });

  it("finds nothing for a feature the new class lacks, a subclass feature, or a replaced class", () => {
    const bard = {
      levels: [{ class: { name: "Bard", source: "XPHB" } }],
    } as unknown as CharacterDefinition;
    const bardRow = { ...one, name: "Bard", classFeatures: ["Expertise|Bard|XPHB|6"] };
    expect(featureMover(rogue("PHB"), bard, [classic], [bardRow])({ ...key, level: 6 })).toBe(
      undefined,
    );
    expect(move({ ...key, name: "Sneak Attack", level: 1 })).toEqual(undefined);
    expect(move({ ...key, level: 1, subclass: { shortName: "Thief", source: "PHB" } })).toBe(
      undefined,
    );
  });
});

describe("givesWeaponMastery", () => {
  it("is true where a class row lists Weapon Mastery", () => {
    expect(givesWeaponMastery([one])).toBe(true);
    expect(givesWeaponMastery([classic])).toBe(false);
  });
});
