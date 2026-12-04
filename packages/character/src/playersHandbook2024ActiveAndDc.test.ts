import { describe, expect, it } from "vitest";
import type { CharacterDefinition } from "./definition.ts";
import { type DcSheet, featureDcs } from "./featureDcs.ts";
import { FEATURE_MECHANICS } from "./featureMechanicRecords.ts";
import { SUBCLASS_NAMES, startableFeatures } from "./heldFeatures.ts";
import { definition } from "./test/vex.ts";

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

const startable = (holder: CharacterDefinition, name: string) =>
  startableFeatures(holder).find((feature) => feature.name === name);

const INCAPACITATED = ["incapacitated"];

describe("the 2024 Player's Handbook active and dc features", () => {
  it.each<[string, string, number, string, number | undefined, string[]]>([
    ["Bard", "Glamour", 14, "Unbreakable Majesty", 10, INCAPACITATED],
    ["Druid", "Sea", 3, "Wrath of the Sea", 100, INCAPACITATED],
    ["Druid", "Stars", 3, "Starry Form", 100, INCAPACITATED],
    ["Fighter", "Psi Warrior", 15, "Bulwark of Force", 10, INCAPACITATED],
    ["Monk", "Elements", 3, "Elemental Attunement", 100, INCAPACITATED],
    ["Monk", "Shadow", 17, "Cloak of Shadows", 10, INCAPACITATED],
    ["Paladin", "Vengeance", 20, "Avenging Angel", 100, []],
    ["Rogue", "Soulknife", 13, "Psychic Veil", 600, []],
  ])(
    "lists a level %#: %s %s %i %s as startable for %s rounds",
    (cls, sub, level, name, rounds, endsOn) => {
      const holder = classOf(cls, level, sub);
      expect(startable(holder, name)).toEqual(expect.objectContaining({ name, rounds, endsOn }));
      expect(startable(classOf(cls, level - 1, sub), name)).toBeUndefined();
    },
  );

  it("runs Avenging Angel for 10 minutes where the 2014 feature runs an hour", () => {
    expect(startable(classOf("Paladin", 20, "Vengeance"), "Avenging Angel")?.rounds).toBe(100);
  });

  const dc = (computed: number) => ({ computed, manual: null, terms: [] });
  const sheet: DcSheet = {
    modifier: () => 0,
    ability: () => dc(15),
    spell: (className) => dc(className.length),
  };
  const dcsOf = (holder: CharacterDefinition, name: string) =>
    featureDcs(holder, sheet).filter(({ feature }) => feature.name === name);

  it.each([
    ["Bard", "Glamour", 3, "Beguiling Magic", 4],
    ["Bard", "Glamour", 14, "Unbreakable Majesty", 4],
    ["Druid", "Sea", 3, "Wrath of the Sea", 5],
    ["Ranger", "Gloom Stalker", 11, "Stalker's Flurry", 6],
    ["Rogue", "Arcane Trickster", 17, "Spell Thief", 5],
    ["Sorcerer", "Aberrant", 18, "Warping Implosion", 8],
    ["Warlock", "Archfey", 3, "Steps of the Fey", 7],
    ["Warlock", "Archfey", 6, "Misty Escape", 7],
    ["Warlock", "Fiend", 14, "Hurl Through Hell", 7],
  ])(
    "sets the %s %s level %i %s save DC from the class's spell save DC",
    (cls, sub, level, name, saveDc) => {
      expect(dcsOf(classOf(cls, level, sub), name)).toMatchObject([{ saveDc: dc(saveDc) }]);
      expect(dcsOf(classOf(cls, level - 1, sub), name)).toEqual([]);
    },
  );

  it("sets the Monk's Focus DC from Wisdom", () => {
    expect(dcsOf(classOf("Monk", 2), "Monk's Focus")).toMatchObject([
      { label: "Focus", saveDc: dc(15) },
    ]);
  });

  it("counts Steps of the Fey by Charisma modifier, a long rest restoring them", () => {
    const steps = FEATURE_MECHANICS.find(
      ({ ref }) => ref.name === "Steps of the Fey" && ref.source === "XPHB",
    );
    expect(steps?.mechanics).toContainEqual({ kind: "uses", count: "cha", reset: "long" });
  });

  it("gives every Dragonborn a Fly Speed equal to its Speed while Draconic Flight runs, from level 5", () => {
    const flight = FEATURE_MECHANICS.filter(
      ({ ref }) => ref.name === "Draconic Flight" && ref.source === "XPHB",
    );
    expect(flight).toHaveLength(1);
    expect(flight[0]?.races).toHaveLength(11);
    expect(flight[0]?.mechanics).toEqual(
      expect.arrayContaining([
        { kind: "active", rounds: 100, endsOn: INCAPACITATED },
        { kind: "speed", equalToWalk: ["fly"], while: "active" },
      ]),
    );
  });

  it("marks Psychic Blades narrative, as the blade is no creature", () => {
    const blades = FEATURE_MECHANICS.filter(
      ({ ref }) => ref.name === "Psychic Blades" && ref.source === "XPHB",
    );
    expect(blades.map(({ narrative }) => narrative)).toEqual([true]);
  });
});
