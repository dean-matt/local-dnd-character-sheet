import { describe, expect, it } from "vitest";
import {
  characterDerivedSchema,
  derivedValue,
  polymorphedAttacks,
  polymorphedDerived,
} from "./index.ts";
import { derivedInput, PERCEPTION, STEALTH } from "./test/vex.ts";

const GIANT_APE = {
  name: "Giant Ape",
  scores: { str: 23, dex: 14, con: 18, int: 7, wis: 12, cha: 7 },
  saves: { con: 7 },
  skills: { athletics: 9, perception: 4 },
  armorClass: 12,
  proficiencyBonus: 3,
  initiative: { bonus: 2 },
  speed: { walk: 40, climb: 40 },
};

const ATHLETICS = { name: "Athletics", source: "XPHB" };
const own = { computed: 5, manual: 8 };
const ownSkill = (ref: { name: string; source: string }, ability: string | null) => ({
  ref,
  ability,
  modifier: own,
  passive: own,
});

const derived = characterDerivedSchema.parse(
  derivedInput({
    abilityScores: { str: own, dex: own, con: own, int: own, wis: own, cha: own },
    savingThrows: { str: own, dex: own, con: own, int: own, wis: own, cha: own },
    concentrationSave: own,
    armorClass: { computed: 16, manual: 18 },
    proficiencyBonus: { computed: 2, manual: 4 },
    initiative: { computed: 1, manual: 3 },
    speed: { computed: { walk: 30 }, manual: { walk: 35 } },
    carriedWeight: 120,
    skills: [
      ownSkill(ATHLETICS, "str"),
      ownSkill(PERCEPTION, "wis"),
      ownSkill(STEALTH, "dex"),
      ownSkill({ name: "Gambling", source: "Homebrew" }, null),
    ],
    rollEffects: { computed: [{ source: "Cloak of Elvenkind", mode: "advantage", roll: "skill" }] },
    rollOptions: {
      computed: [{ source: "Lucky", value: 1, roll: "save", condition: "once a day" }],
    },
  }),
);

const calm = { exhaustion: 0, temporaryModifiers: [], conditions: [] };
const ruled = { edition: "classic" as const, houseRules: {} };

describe("polymorphedDerived", () => {
  it("reads the form's scores, modifiers and checks, past any override", () => {
    const form = polymorphedDerived(derived, GIANT_APE, calm, ruled);

    expect(form.abilityScores.str).toEqual({
      computed: 23,
      manual: null,
      terms: [{ label: "Giant Ape", value: 23 }],
    });
    expect(derivedValue(form.abilityModifiers.int)).toBe(-2);
    expect(derivedValue(form.abilityChecks.str)).toBe(6);
  });

  it("reads a listed save or skill, and the form's modifier for the rest", () => {
    const form = polymorphedDerived(derived, GIANT_APE, calm, ruled);

    expect(form.savingThrows.con.terms).toEqual([{ label: "Giant Ape's stat block", value: 7 }]);
    expect(derivedValue(form.savingThrows.con)).toBe(7);
    expect(derivedValue(form.savingThrows.dex)).toBe(2);
    expect(form.skills.map((skill) => derivedValue(skill.modifier))).toEqual([9, 4, 2, 0]);
    expect(form.skills.map((skill) => derivedValue(skill.passive))).toEqual([19, 14, 12, 10]);
  });

  it("drops what the character's own features and gear give", () => {
    const form = polymorphedDerived(derived, GIANT_APE, calm, ruled);

    expect(form.concentrationSave).toBeNull();
    expect(derivedValue(form.rollEffects)).toEqual([]);
    expect(derivedValue(form.rollOptions)).toEqual([]);
  });

  it("keeps exhaustion and temporary modifiers, which come from outside the character", () => {
    const form = polymorphedDerived(
      derived,
      GIANT_APE,
      {
        exhaustion: 2,
        temporaryModifiers: [
          { name: "Curse", target: { kind: "check" }, amount: -1, endsOn: null },
          { name: "Blessing", target: { kind: "save", ability: "con" }, amount: 1, endsOn: null },
          { name: "Shield of Faith", target: { kind: "armorClass" }, amount: 2, endsOn: null },
          { name: "Longstrider", target: { kind: "speed" }, amount: 10, endsOn: null },
        ],
        conditions: [],
      },
      { edition: "one", houseRules: {} },
    );

    expect(derivedValue(form.abilityChecks.str)).toBe(2);
    expect(derivedValue(form.savingThrows.con)).toBe(4);
    expect(derivedValue(form.skills[0]?.modifier ?? own)).toBe(4);
    expect(derivedValue(form.skills[0]?.passive ?? own)).toBe(18);
    expect(derivedValue(form.armorClass)).toBe(14);
    expect(derivedValue(form.initiative)).toBe(-3);
    expect(derivedValue(form.speed)).toEqual({ walk: 50, climb: 50 });
  });

  it("reads the form's armor class, proficiency bonus, initiative and speed, past any override", () => {
    const form = polymorphedDerived(derived, GIANT_APE, calm, ruled);

    expect(form.armorClass).toEqual({
      computed: 12,
      manual: null,
      terms: [{ label: "Giant Ape's stat block", value: 12 }],
    });
    expect(derivedValue(form.proficiencyBonus)).toBe(3);
    expect(derivedValue(form.initiative)).toBe(2);
    expect(form.speed.manual).toBeNull();
    expect(derivedValue(form.speed)).toEqual({ walk: 40, climb: 40 });
    expect(form.carriedWeight).toBe(0);
  });

  it("zeroes the form's speed while Restrained", () => {
    const form = polymorphedDerived(
      derived,
      GIANT_APE,
      { ...calm, conditions: [{ name: "Restrained", source: "PHB" }] },
      ruled,
    );

    expect(derivedValue(form.speed)).toEqual({ walk: 0, climb: 0 });
  });

  it("rolls initiative with the Advantage the form's stat block gives", () => {
    const form = polymorphedDerived(
      derived,
      { ...GIANT_APE, initiative: { bonus: 2, mode: "advantage" } },
      calm,
      ruled,
    );

    expect(derivedValue(form.rollEffects)).toEqual([
      { source: "Giant Ape", mode: "advantage", roll: "initiative" },
    ]);
  });

  it("leaves the rest of the character's numbers alone", () => {
    const form = polymorphedDerived(derived, GIANT_APE, calm, ruled);

    expect(form.hitPointMaximum).toBe(derived.hitPointMaximum);
    expect(form.skills.map((skill) => skill.ref)).toEqual(derived.skills.map((skill) => skill.ref));
  });
});

describe("polymorphedAttacks", () => {
  const ape = {
    name: "Giant Ape",
    attacks: [
      { name: "Fist", bonus: 9, damage: [{ dice: "3d10", bonus: 6, type: "bludgeoning" }] },
    ],
  };

  it("reads each attack's bonus and damage off the stat block", () => {
    expect(polymorphedAttacks(ape, calm, ruled)).toEqual([
      {
        name: "Fist",
        attackBonus: {
          computed: 9,
          manual: null,
          terms: [{ label: "Giant Ape's stat block", value: 9 }],
        },
        damage: [{ dice: "3d10", bonus: 6, type: "bludgeoning" }],
      },
    ]);
  });

  it("adds what another creature put on the character: attack roll modifiers and 2024 exhaustion", () => {
    const [fist] = polymorphedAttacks(
      ape,
      {
        exhaustion: 1,
        temporaryModifiers: [
          { name: "Bless", target: { kind: "attackRolls" }, amount: 2, endsOn: null },
          { name: "Curse", target: { kind: "check" }, amount: -1, endsOn: null },
        ],
      },
      { edition: "one", houseRules: {} },
    );
    expect(fist?.attackBonus.terms.map(({ label }) => label)).toEqual([
      "Giant Ape's stat block",
      "Bless",
      "Exhaustion 1: -2",
    ]);
    expect(fist?.attackBonus.computed).toBe(9);
  });
});
