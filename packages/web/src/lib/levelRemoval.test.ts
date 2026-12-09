import type { CharacterDefinition } from "@dnd/character";
import { describe, expect, it } from "vitest";
import { characterRecord } from "../test/records.ts";
import { withoutLevelsFrom, withoutNewestLevel } from "./levelRemoval.ts";

const PHB = (name: string) => ({ name, source: "PHB" });
const FIGHTER = PHB("Fighter");
const WIZARD = PHB("Wizard");
const CHAMPION = PHB("Champion");
const choice = (name: string, level: number, subclass = false) => ({
  feature: {
    ...PHB(name),
    className: "Fighter",
    classSource: "PHB",
    ...(subclass && { subclass: { shortName: "Champion", source: "PHB" } }),
    level,
  },
  options: [PHB(`${name} option`)],
});

const definition = (edit: Partial<CharacterDefinition>): CharacterDefinition => ({
  ...characterRecord("1", "Vex").definition,
  ...edit,
});

describe("withoutNewestLevel, a spell picked for a class feature", () => {
  const WARLOCK = PHB("Warlock");
  const grantor = (name: string, cls: typeof WIZARD, level: number) => ({
    kind: "classFeature" as const,
    ref: PHB(name),
    class: cls,
    level,
  });

  it("goes with the level that brought the feature", () => {
    const arcanum = grantor("Mystic Arcanum (6th level)", WARLOCK, 11);
    const before = definition({
      levels: Array.from({ length: 11 }, () => ({ class: WARLOCK })),
      spells: [
        { ref: PHB("Light"), prepared: true },
        { ref: PHB("Eyebite"), prepared: true, pickedFor: arcanum },
      ],
    });

    expect(withoutNewestLevel(before).spells).toEqual([{ ref: PHB("Light"), prepared: true }]);
  });

  it("stays a known spell, unmarked, where the feature picked from the spellbook", () => {
    const mastery = grantor("Spell Mastery", WIZARD, 18);
    const before = definition({
      levels: Array.from({ length: 18 }, () => ({ class: WIZARD })),
      spells: [{ ref: PHB("Shield"), prepared: true, pickedFor: mastery }],
    });

    expect(withoutNewestLevel(before).spells).toEqual([{ ref: PHB("Shield"), prepared: true }]);
  });

  it("goes with the level where a homebrew effect has the feature pick from elsewhere", () => {
    const mastery = grantor("Spell Mastery", WIZARD, 18);
    const before = definition({
      levels: Array.from({ length: 18 }, () => ({ class: WIZARD })),
      spells: [{ ref: PHB("Shield"), prepared: true, pickedFor: mastery }],
    });
    const effects = new Map([
      ["Spell Mastery|PHB", [{ kind: "spells" as const, picks: [{ count: 2, from: "Wizard" }] }]],
    ]);

    expect(withoutNewestLevel(before, { effects }).spells).toEqual([]);
  });
});

describe("withoutNewestLevel, a spell picked for a homebrew feature", () => {
  const HB = (name: string) => ({ name, source: "HB" });
  const RUNEBLADE = { homebrewId: "class-1" };
  const DABBLER = { homebrewId: "feat-1" };
  const WARD = { homebrewId: "option-1" };
  const names = new Map([
    ["class-1", "Runeblade"],
    ["feat-1", "Dabbler"],
    ["option-1", "Ward Rune"],
  ]);
  const feature = (name: string, level: number) => ({
    ...HB(name),
    className: "Runeblade",
    classSource: "HB",
    level,
  });
  const byFeature = (name: string, level: number) => ({
    kind: "classFeature" as const,
    ref: HB(name),
    class: HB("Runeblade"),
    level,
  });
  const runeblade = (count: number) => Array.from({ length: count }, () => ({ class: RUNEBLADE }));

  it("goes with the level that brought the homebrew class's feature", () => {
    const kept = { ref: PHB("Shield"), prepared: true, pickedFor: byFeature("Rune Lore", 2) };
    const before = definition({
      levels: runeblade(3),
      spells: [kept, { ref: PHB("Fireball"), prepared: true, pickedFor: byFeature("Secret", 3) }],
    });
    const spellPicks = [feature("Rune Lore", 2), feature("Secret", 3)].map((held) => ({
      origin: "class" as const,
      feature: held,
      picks: [{ count: 1, from: "Wizard" }],
    }));

    expect(withoutNewestLevel(before, { names, spellPicks }).spells).toEqual([kept]);
  });

  it("stays a known spell, unmarked, where the homebrew feature picked from the spellbook", () => {
    const before = definition({
      levels: runeblade(3),
      spells: [{ ref: PHB("Shield"), prepared: true, pickedFor: byFeature("Mastery", 3) }],
    });
    const spellPicks = [
      {
        origin: "class" as const,
        feature: feature("Mastery", 3),
        picks: [{ count: 1, from: "book" }],
      },
    ];

    expect(withoutNewestLevel(before, { names, spellPicks }).spells).toEqual([
      { ref: PHB("Shield"), prepared: true },
    ]);
  });

  it("goes with the level that took the homebrew feat or option, or the feat that took the option", () => {
    const fighter = { kind: "class", ref: FIGHTER } as const;
    const picked = (
      name: string,
      pickedFor: { kind: "feat" | "optionalFeature"; ref: { name: string; source: string } },
    ) => ({
      ref: PHB(name),
      prepared: true,
      pickedFor,
    });
    const before = definition({
      levels: [{ class: FIGHTER }, { class: FIGHTER }],
      feats: [{ ref: DABBLER, grantedBy: fighter, level: 2 }],
      optionalFeatures: [
        { ref: WARD, featureType: "RN", grantedBy: { kind: "feat", ref: DABBLER } },
      ],
      spells: [
        picked("Light", { kind: "feat", ref: HB("Dabbler") }),
        picked("Shield", { kind: "optionalFeature", ref: HB("Ward Rune") }),
      ],
    });

    const after = withoutNewestLevel(before, { names });

    expect(after.optionalFeatures).toEqual([]);
    expect(after.spells).toEqual([]);
  });
});

describe("withoutNewestLevel", () => {
  it("takes the choices of every subclass level a level choosing the subclass brought", () => {
    const kept = [choice("Fighting Style", 1), choice("Action Surge", 2)];
    const before = definition({
      levels: [{ class: FIGHTER }, { class: FIGHTER }, { class: FIGHTER, subclass: CHAMPION }],
      featureChoices: [
        ...kept,
        choice("Early Gift", 2, true),
        choice("Improved Critical", 3, true),
      ],
    });

    const after = withoutNewestLevel(before);

    expect(after.levels).toEqual([{ class: FIGHTER }, { class: FIGHTER }]);
    expect(after.featureChoices).toEqual(kept);
  });

  it("takes only the subclass level reached where the subclass was chosen earlier", () => {
    const early = choice("Improved Critical", 3, true);
    const before = definition({
      levels: [
        { class: FIGHTER },
        { class: FIGHTER },
        { class: FIGHTER, subclass: CHAMPION },
        { class: FIGHTER },
      ],
      featureChoices: [early, choice("Late Gift", 4, true)],
    });

    expect(withoutNewestLevel(before).featureChoices).toEqual([early]);
  });

  it("keeps a pick no level-up stamped and what an earlier level brought", () => {
    const spells = [
      { ref: PHB("Shield"), prepared: false },
      { ref: PHB("Fire Bolt"), prepared: false, pickedAt: 1 },
    ];
    const feats = [{ ref: PHB("Alert"), grantedBy: { kind: "class", ref: FIGHTER }, level: 1 }];
    const before = definition({
      levels: [{ class: FIGHTER }, { class: FIGHTER }],
      spells: [...spells, { ref: PHB("Misty Step"), prepared: false, pickedAt: 2 }],
      feats: [
        ...feats,
        { ref: PHB("Lucky"), grantedBy: { kind: "class", ref: FIGHTER }, level: 2 },
      ] as CharacterDefinition["feats"],
      experience: 300,
    });

    const after = withoutNewestLevel(before);

    expect(after.spells).toEqual(spells);
    expect(after.feats).toEqual(feats);
    expect(after.experience).toBe(300);
  });

  it("takes the picks made for a feat or an option the level took, unless another copy stays", () => {
    const adept = PHB("Martial Adept");
    const style = PHB("Superior Technique");
    const byFeat = { kind: "feat", ref: adept } as const;
    const byStyle = { kind: "optionalFeature", ref: style } as const;
    const fighter = { kind: "class", ref: FIGHTER } as const;
    const maneuver = (
      name: string,
      grantedBy: CharacterDefinition["optionalFeatures"][number]["grantedBy"],
    ) => ({
      ref: PHB(name),
      featureType: "MV:B",
      grantedBy,
    });
    const keptPicks = [maneuver("Parry", { kind: "feat", ref: PHB("Alert") })];
    const before = definition({
      levels: [{ class: FIGHTER }, { class: FIGHTER }],
      feats: [{ ref: adept, grantedBy: fighter, level: 2 }],
      optionalFeatures: [
        ...keptPicks,
        { ref: style, featureType: "FS:F", grantedBy: fighter, level: 2 },
        maneuver("Riposte", byFeat),
        maneuver("Feint", byStyle),
      ],
      spells: [{ ref: PHB("Light"), prepared: false, pickedFor: byFeat }],
    });

    const after = withoutNewestLevel(before);

    expect(after.optionalFeatures).toEqual(keptPicks);
    expect(after.spells).toEqual([]);

    const twice = definition({
      ...before,
      feats: [{ ref: adept, grantedBy: fighter, level: 1 }, ...before.feats],
    });
    expect(withoutNewestLevel(twice).optionalFeatures).toContainEqual(maneuver("Riposte", byFeat));
  });

  it("drops the level's own departures, and every prerequisite note once one class is left", () => {
    const gain = { field: "levels.1.rolled", note: "Level 2 gains 12 hit points." };
    const before = definition({
      levels: [{ class: FIGHTER }, { class: FIGHTER, rolled: 12, typed: true }, { class: WIZARD }],
      departures: [
        gain,
        { field: "levels.0.class", note: "Multiclassing in or out of Fighter needs Strength 13." },
        {
          field: "levels.2.class",
          note: "Multiclassing in or out of Wizard needs Intelligence 13.",
        },
        { field: "levels.2.rolled", note: "Level 3 gains 9 hit points." },
        { field: "race", note: "Kept." },
      ],
    });

    expect(withoutNewestLevel(before).departures).toEqual([gain, { field: "race", note: "Kept." }]);
  });

  it("leaves a character of one level as it is", () => {
    const before = definition({ levels: [{ class: FIGHTER }] });

    expect(withoutNewestLevel(before)).toBe(before);
  });
});

describe("withoutLevelsFrom", () => {
  it("takes the level and every level after it, with what each brought", () => {
    const before = definition({
      levels: [{ class: FIGHTER }, { class: FIGHTER }, { class: FIGHTER, subclass: CHAMPION }],
      featureChoices: [choice("Fighting Style", 1), choice("Action Surge", 2)],
    });

    expect(withoutLevelsFrom(before, 2)).toEqual(
      definition({ levels: [{ class: FIGHTER }], featureChoices: [choice("Fighting Style", 1)] }),
    );
  });

  it("keeps level 1, which a character cannot be without", () => {
    const before = definition({ levels: [{ class: FIGHTER }, { class: WIZARD }] });

    expect(withoutLevelsFrom(before, 1).levels).toEqual([{ class: FIGHTER }]);
  });
});
