import type { ClassGrants } from "@dnd/catalog";
import type { CharacterDefinition } from "@dnd/character";
import { describe, expect, it } from "vitest";
import { featureMover, masteryLimit, type OwnedFeatures } from "./featureMover.ts";

/** The mover reads only a definition's levels. */
const rogue = (source: string) =>
  ({ levels: [{ class: { name: "Rogue", source } }] }) as unknown as CharacterDefinition;

const grants = (
  features: [name: string, source: string, level: number, text?: string][],
  resources: ClassGrants["resources"] = [],
): ClassGrants => ({
  level: 6,
  resources,
  spellSlots: [],
  optionalFeatures: [],
  features: features.map(([name, source, level, text]) => ({
    name,
    source,
    level,
    json: { name, source, ...(text && { entries: [text] }) },
  })),
});

const owned = (
  className: string,
  classSource: string,
  features: Parameters<typeof grants>[0],
  subclass?: { name: string; shortName: string; source: string },
): OwnedFeatures => ({
  owner: {
    className,
    classSource,
    ...(subclass && { subclass: { shortName: subclass.shortName, source: subclass.source } }),
  },
  row: subclass
    ? { name: subclass.name, source: subclass.source }
    : { name: className, source: classSource },
  grants: grants(features),
});

const classic = [
  owned("Rogue", "PHB", [
    ["Expertise", "PHB", 1],
    ["Sneak Attack", "PHB", 1],
    ["Expertise", "PHB", 6],
  ]),
  owned("Rogue", "PHB", [["Thief Trick", "PHB", 3]], {
    name: "Thief",
    shortName: "Thief",
    source: "PHB",
  }),
];
const one = [
  owned("Rogue", "XPHB", [
    ["Expertise", "XPHB", 1],
    ["Weapon Mastery", "XPHB", 1],
    ["Expertise", "XPHB", 6],
  ]),
  owned("Rogue", "XPHB", [["Thief Trick", "XPHB", 3]], {
    name: "Thief",
    shortName: "Thief",
    source: "XPHB",
  }),
];

describe("featureMover", () => {
  const move = featureMover(rogue("PHB"), rogue("XPHB"), classic, one);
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

  it("finds a subclass feature under the new subclass of the same name", () => {
    expect(
      move({
        ...key,
        name: "Thief Trick",
        level: 3,
        subclass: { shortName: "Thief", source: "PHB" },
      }),
    ).toEqual({
      name: "Thief Trick",
      source: "XPHB",
      className: "Rogue",
      classSource: "XPHB",
      subclass: { shortName: "Thief", source: "XPHB" },
      level: 3,
    });
  });

  it("finds nothing for a feature the new class lacks, or a replaced class or subclass", () => {
    const bard = {
      levels: [{ class: { name: "Bard", source: "XPHB" } }],
    } as unknown as CharacterDefinition;
    const bardRows = [owned("Bard", "XPHB", [["Expertise", "XPHB", 6]])];
    expect(featureMover(rogue("PHB"), bard, classic, bardRows)({ ...key, level: 6 })).toBe(
      undefined,
    );
    expect(move({ ...key, name: "Sneak Attack", level: 1 })).toBe(undefined);
    const swapped = [
      one[0] as OwnedFeatures,
      owned("Rogue", "XPHB", [["Thief Trick", "XPHB", 3]], {
        name: "Soulknife",
        shortName: "Soulknife",
        source: "XPHB",
      }),
    ];
    expect(
      featureMover(
        rogue("PHB"),
        rogue("XPHB"),
        classic,
        swapped,
      )({ ...key, name: "Thief Trick", level: 3, subclass: { shortName: "Thief", source: "PHB" } }),
    ).toBe(undefined);
  });
});

describe("masteryLimit", () => {
  it("reads the count a class prints, else the one its feature states, and nothing from a subclass", () => {
    const fighter: OwnedFeatures = {
      owner: { className: "Fighter", classSource: "XPHB" },
      row: { name: "Fighter", source: "XPHB" },
      grants: grants(
        [["Weapon Mastery", "XPHB", 1]],
        [{ resourceKey: "weapon_mastery", value: "3" }],
      ),
    };
    const paladin = owned("Paladin", "XPHB", [
      [
        "Weapon Mastery",
        "XPHB",
        1,
        "use the mastery properties of two kinds of Simple or Martial weapons",
      ],
    ]);
    expect(masteryLimit([fighter, paladin, ...one.slice(1)])).toBe(5);
    expect(masteryLimit(classic)).toBe(0);
  });
});
