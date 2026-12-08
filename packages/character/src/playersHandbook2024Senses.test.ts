import { describe, expect, it } from "vitest";
import type { CharacterCatalog } from "./catalog.ts";
import type { CharacterDefinition } from "./definition.ts";
import { speedWithFeats } from "./featEffects.ts";
import { featGrants } from "./featGrants.ts";
import { FEATURE_MECHANICS } from "./featureMechanicRecords.ts";
import { heldFeatures } from "./heldFeatures.ts";
import { definition } from "./test/vex.ts";

const catalog = {
  featGrants: new Map(),
  itemSkills: new Map(),
  skills: [],
  raceDefenses: { resistChoice: [] },
} as unknown as CharacterCatalog;

const classOf = (
  className: string,
  count: number,
  subclass?: string,
  extra: Partial<CharacterDefinition> = {},
): CharacterDefinition => ({
  ...definition,
  edition: "one",
  feats: [],
  optionalFeatures: [],
  levels: Array.from({ length: count }, (_, index) => ({
    class: { name: className, source: "XPHB" },
    ...(index === 0 && subclass ? { subclass: { name: subclass, source: "XPHB" } } : {}),
  })),
  ...extra,
});

const grants = (character: CharacterDefinition) => featGrants(character, catalog);
const sense = (character: CharacterDefinition, name: string) =>
  grants(character).senses.find((grant) => grant.from === name);

describe("the 2024 Player's Handbook sense, speed and defense features", () => {
  it.each([
    ["Ranger", 18, undefined, "Feral Senses", "blindsight", 30, undefined],
    ["Ranger", 3, "Gloom Stalker", "Umbral Sight", "darkvision", 60, 60],
    ["Monk", 3, "Warrior of Shadow", "Darkvision", "darkvision", 60, 60],
  ] as const)(
    "gives a level %i %s (%s) %s",
    (className, level, subclass, name, kind, range, raceBonus) => {
      expect(sense(classOf(className, level, subclass), name)).toEqual({
        name: kind,
        range,
        from: name,
        ...(raceBonus && { raceBonus }),
      });
      expect(sense(classOf(className, level - 1, subclass), name)).toBeUndefined();
    },
  );

  it("gives the Witch Sight invocation truesight out to 30 feet", () => {
    const witch = classOf("Warlock", 15, undefined, {
      optionalFeatures: [
        {
          featureType: "EI",
          ref: { name: "Witch Sight", source: "XPHB" },
          grantedBy: { kind: "class", ref: { name: "Warlock", source: "XPHB" } },
        },
      ],
    });
    expect(sense(witch, "Witch Sight")).toMatchObject({ name: "truesight", range: 30 });
  });

  it("makes a Warlock of the Archfey and a Land Druid immune to the condition their feature names", () => {
    const immune = (character: CharacterDefinition) =>
      grants(character).defenses.flatMap(({ conditionImmune }) => conditionImmune);
    expect(immune(classOf("Warlock", 10, "Archfey Patron"))).toEqual(["charmed"]);
    expect(immune(classOf("Warlock", 9, "Archfey Patron"))).toEqual([]);
    expect(immune(classOf("Druid", 10, "Circle of the Land"))).toEqual(["poisoned"]);
  });

  it("holds the Warlock DC and long-rest use, restored by a pact slot, of Beguiling Defenses and the short-rest use of The Third Eye", () => {
    const mechanics = (character: CharacterDefinition, name: string) =>
      heldFeatures(character).find(({ ref }) => ref.name === name)?.entry.mechanics;
    expect(mechanics(classOf("Warlock", 10, "Archfey Patron"), "Beguiling Defenses")).toEqual(
      expect.arrayContaining([
        { kind: "dc", spell: "Warlock" },
        { kind: "uses", count: 1, reset: "long", refresh: { pact: true } },
      ]),
    );
    expect(mechanics(classOf("Wizard", 10, "Diviner"), "The Third Eye")).toEqual(
      expect.arrayContaining([{ kind: "uses", count: 1, reset: "short" }]),
    );
  });

  const featureOf = (name: string, className: string, shortName: string, level: number) => ({
    name,
    source: "XPHB",
    className,
    classSource: "XPHB",
    subclass: { shortName, source: "XPHB" },
    level,
  });
  const picking = (
    character: CharacterDefinition,
    feature: ReturnType<typeof featureOf>,
    option: string,
  ): CharacterDefinition => ({
    ...character,
    featureChoices: [{ feature, options: [], picks: { option: [option] } }],
  });
  const running = (character: CharacterDefinition, name: string) => ({
    ...character,
    started: new Set([name]),
  });

  it("gives a Wild Heart Barbarian the Aspect of the Wilds option picked, and none before a pick", () => {
    const aspect = featureOf("Aspect of the Wilds", "Barbarian", "Wild Heart", 6);
    const barbarian = classOf("Barbarian", 6, "Path of the Wild Heart");
    const speed = (character: CharacterDefinition) =>
      speedWithFeats({ walk: 30 }, character, undefined);
    expect(sense(barbarian, "Aspect of the Wilds")).toBeUndefined();
    expect(speed(barbarian).matches).toEqual([]);
    expect(sense(picking(barbarian, aspect, "owl"), "Aspect of the Wilds")).toEqual({
      name: "darkvision",
      range: 60,
      raceBonus: 60,
      from: "Aspect of the Wilds",
    });
    expect(speed(picking(barbarian, aspect, "owl")).matches).toEqual([]);
    expect(speed(picking(barbarian, aspect, "panther")).matches.map(({ mode }) => mode)).toEqual([
      "climb",
    ]);
    expect(speed(picking(barbarian, aspect, "salmon")).matches.map(({ mode }) => mode)).toEqual([
      "swim",
    ]);
    expect(sense(picking(barbarian, aspect, "salmon"), "Aspect of the Wilds")).toBeUndefined();
  });

  it("gives The Third Eye's darkvision out to 120 feet only while it runs with darkvision picked", () => {
    const eye = featureOf("The Third Eye", "Wizard", "Diviner", 10);
    const diviner = classOf("Wizard", 10, "Diviner");
    const seeing = picking(diviner, eye, "darkvision");
    expect(sense(seeing, "The Third Eye")).toBeUndefined();
    expect(sense(running(seeing, "The Third Eye"), "The Third Eye")).toEqual({
      name: "darkvision",
      range: 120,
      from: "The Third Eye",
    });
    expect(
      sense(running(picking(diviner, eye, "see invisibility"), "The Third Eye"), "The Third Eye"),
    ).toBeUndefined();
  });

  it("gives a 2024 Dwarf tremorsense out to 60 feet only while Stonecunning runs", () => {
    const dwarf = { ...classOf("Fighter", 1), race: { name: "Dwarf", source: "XPHB" } };
    expect(sense(dwarf, "Stonecunning")).toBeUndefined();
    expect(sense(running(dwarf, "Stonecunning"), "Stonecunning")).toEqual({
      name: "tremorsense",
      range: 60,
      from: "Stonecunning",
    });
  });

  it.each([
    [0, "fire"],
    [1, "cold"],
    [2, "lightning"],
    [3, "poison"],
  ])("gives Nature's Ward the resistance of the land in spell block %i, %s", (block, damage) => {
    const druid = classOf("Druid", 10, "Circle of the Land");
    const ward = (character: CharacterDefinition) =>
      grants(character).defenses.filter(({ from }) => from === "Nature's Ward");
    const resisted = (character: CharacterDefinition) =>
      ward(character).flatMap(({ resist }) => resist);
    expect(resisted(druid)).toEqual([]);
    const chosen = {
      ...druid,
      spellBlocks: [
        {
          grantor: {
            kind: "subclass" as const,
            ref: { name: "Circle of the Land", source: "XPHB" },
            class: { name: "Druid", source: "XPHB" },
          },
          block,
        },
      ],
    };
    expect(resisted(chosen)).toEqual([damage]);
    expect(ward(chosen).flatMap(({ conditionImmune }) => conditionImmune)).toEqual(["poisoned"]);
    expect(
      resisted(classOf("Druid", 9, "Circle of the Land", { spellBlocks: chosen.spellBlocks })),
    ).toEqual([]);
  });

  it("gives a 2024 Barbarian 10 feet from level 5 unless heavy armor is worn", () => {
    const speed = (heavy: boolean, level: number) =>
      speedWithFeats({ walk: 30 }, classOf("Barbarian", level), heavy ? "heavy" : "medium").speed
        .walk;
    expect(speed(false, 5)).toBe(40);
    expect(speed(true, 5)).toBe(30);
    expect(speed(false, 4)).toBe(30);
  });

  it("gives an Oath of Glory Paladin 10 feet from level 7", () => {
    const speed = (level: number) =>
      speedWithFeats({ walk: 30 }, classOf("Paladin", level, "Oath of Glory"), undefined).speed
        .walk;
    expect(speed(7)).toBe(40);
    expect(speed(6)).toBe(30);
  });

  it("marks the species, feat and choice features narrative where the row or the pick holds the effect", () => {
    const narrative = (name: string) =>
      FEATURE_MECHANICS.filter(({ ref }) => ref.name === name && ref.source === "XPHB").map(
        ({ narrative }) => narrative,
      );
    for (const name of [
      "Blind Fighting",
      "Boon of Energy Resistance",
      "Boon of Truesight",
      "Darkvision",
      "Elven Lineage",
      "Epic Boon",
      "Shadow Arts",
      "Unarmored Movement",
    ]) {
      const marks = narrative(name);
      expect(marks.length, name).toBeGreaterThan(0);
      expect(marks.includes(true), name).toBe(true);
    }
  });
});
