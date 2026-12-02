import { describe, expect, it } from "vitest";
import { characterDerivedSchema, derivedValue, wildShapedDerived } from "./index.ts";
import { derivedInput, PERCEPTION, STEALTH } from "./test/vex.ts";

const WOLF = {
  name: "Wolf",
  scores: { str: 12, dex: 15, con: 12, int: 3, wis: 12, cha: 6 },
  saves: { con: 4, wis: 4 },
  skills: { athletics: 5, perception: 3, stealth: 4 },
  armorClass: 13,
  proficiencyBonus: 2,
  initiative: { bonus: 2 },
  speed: { walk: 40 },
};

const ATHLETICS = { name: "Athletics", source: "XPHB" };
const field = (...terms: [string, number][]) => ({
  computed: terms.reduce((sum, [, value]) => sum + value, 0),
  manual: null,
  terms: terms.map(([label, value]) => ({ label, value })),
});
const skill = (ref: typeof ATHLETICS, ability: string, modifier: ReturnType<typeof field>) => ({
  ref,
  ability,
  modifier,
  passive: { computed: 10 + modifier.computed, manual: null, terms: [] },
});

/** A druid with Strength 8, Dexterity 14, Constitution 14 and Wisdom 16, proficient in Constitution and Wisdom saves, Athletics and Perception. */
const derived = characterDerivedSchema.parse(
  derivedInput({
    abilityScores: {
      str: { computed: 8 },
      dex: { computed: 14 },
      con: { computed: 14 },
      int: { computed: 10 },
      wis: { computed: 16, manual: 18 },
      cha: { computed: 11 },
    },
    savingThrows: {
      str: field(["Strength", -1]),
      dex: field(["Dexterity", 2]),
      con: field(["Constitution", 2], ["Proficiency", 2]),
      int: field(["Intelligence", 0]),
      wis: { ...field(["Wisdom", 3], ["Proficiency", 2]), manual: 7 },
      cha: field(["Charisma", 0]),
    },
    concentrationSave: field(["Constitution", 2], ["Proficiency", 2], ["War Caster", 1]),
    skills: [
      skill(ATHLETICS, "str", field(["Strength", -1], ["Proficiency", 2])),
      skill(PERCEPTION, "wis", field(["Wisdom", 3], ["Proficiency", 2])),
      skill(STEALTH, "dex", field(["Dexterity", 2], ["Exhaustion", -1])),
    ],
    armorClass: { computed: 12, manual: 15 },
    initiative: field(["Score 14", 2], ["Alert", 5]),
    speed: { computed: { walk: 30 } },
  }),
);

const calm = { temporaryModifiers: [], conditions: [] };
const terms = (value: { terms: { label: string; value: number }[] }) =>
  value.terms.map(({ label, value }) => `${label} ${value}`);

describe("wildShapedDerived", () => {
  it("takes the beast's physical scores and keeps the druid's mental ones, override and all", () => {
    const shaped = wildShapedDerived(derived, WOLF, calm).derived;

    expect(derivedValue(shaped.abilityScores.str)).toBe(12);
    expect(derivedValue(shaped.abilityModifiers.dex)).toBe(2);
    expect(derivedValue(shaped.abilityScores.con)).toBe(12);
    expect(shaped.abilityScores.wis).toBe(derived.abilityScores.wis);
    expect(shaped.abilityScores.int).toBe(derived.abilityScores.int);
  });

  it("takes the beast's armor class and speed, and initiative from its Dexterity beside the druid's features", () => {
    const shaped = wildShapedDerived(derived, WOLF, calm).derived;

    expect(derivedValue(shaped.armorClass)).toBe(13);
    expect(derivedValue(shaped.speed)).toEqual({ walk: 40 });
    expect(terms(shaped.initiative)).toEqual(["Score 15 2", "Alert 5"]);
    expect(shaped.proficiencyBonus).toBe(derived.proficiencyBonus);
  });

  it("keeps the druid's proficiencies with the beast's physical modifiers", () => {
    const shaped = wildShapedDerived(derived, WOLF, calm).derived;

    expect(terms(shaped.savingThrows.str)).toEqual(["Wolf's Strength 1"]);
    expect(terms(shaped.savingThrows.dex)).toEqual(["Wolf's Dexterity 2"]);
  });

  it("takes the beast's listed bonus where it beats the druid's, and compares both", () => {
    const { derived: shaped, compared } = wildShapedDerived(derived, WOLF, calm);

    expect(terms(shaped.savingThrows.con)).toEqual(["Wolf's stat block 4"]);
    expect(terms(shaped.skills[0]?.modifier ?? field())).toEqual(["Wolf's stat block 5"]);
    expect(terms(shaped.concentrationSave ?? field())).toEqual([
      "Wolf's stat block 4",
      "War Caster 1",
    ]);
    expect(compared.get("savingThrows.con")).toEqual({ own: 3, form: 4 });
    expect(compared.get("skills.Athletics|XPHB")).toEqual({ own: 3, form: 5 });
  });

  it("keeps the druid's own bonus, and compares its override, where it is the higher", () => {
    const { derived: shaped, compared } = wildShapedDerived(derived, WOLF, calm);

    expect(shaped.skills[1]).toBe(derived.skills[1]);
    expect(compared.get("skills.Perception|XPHB")).toEqual({ own: 5, form: 3 });
    expect(shaped.savingThrows.wis).toBe(derived.savingThrows.wis);
    expect(compared.get("savingThrows.wis")).toEqual({ own: 7, form: 4 });
  });

  it("gains the proficiency of a save or skill only the beast lists, at the druid's bonus", () => {
    const { derived: shaped, compared } = wildShapedDerived(derived, WOLF, calm);

    expect(terms(shaped.skills[2]?.modifier ?? field())).toEqual([
      "Wolf's Dexterity 2",
      "Exhaustion -1",
      "Proficiency 2",
    ]);
    expect(shaped.skills[2]?.passive.computed).toBe(13);
    expect(compared.get("skills.Stealth|XPHB")).toEqual({ own: 4, form: 4 });
  });

  it("raises a half proficiency to a full one, and takes the stat block's bonus where higher", () => {
    const half = characterDerivedSchema.parse({
      ...derived,
      skills: [skill(STEALTH, "dex", field(["Dexterity", 2], ["Proficiency", 1]))],
    });
    const { derived: shaped } = wildShapedDerived(half, { ...WOLF, skills: { stealth: 6 } }, calm);

    expect(terms(shaped.skills[0]?.modifier ?? field())).toEqual(["Wolf's stat block 6"]);
    expect(
      terms(wildShapedDerived(half, WOLF, calm).derived.skills[0]?.modifier ?? field()),
    ).toEqual(["Wolf's Dexterity 2", "Proficiency 2"]);
  });
});
