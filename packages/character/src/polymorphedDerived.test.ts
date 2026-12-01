import { describe, expect, it } from "vitest";
import { characterDerivedSchema, derivedValue, polymorphedDerived } from "./index.ts";
import { derivedInput, PERCEPTION, STEALTH } from "./test/vex.ts";

const GIANT_APE = {
  name: "Giant Ape",
  scores: { str: 23, dex: 14, con: 18, int: 7, wis: 12, cha: 7 },
  saves: { con: 7 },
  skills: { athletics: 9, perception: 4 },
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

const calm = { exhaustion: 0, temporaryModifiers: [] };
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
        ],
      },
      { edition: "one", houseRules: {} },
    );

    expect(derivedValue(form.abilityChecks.str)).toBe(2);
    expect(derivedValue(form.savingThrows.con)).toBe(4);
    expect(derivedValue(form.skills[0]?.modifier ?? own)).toBe(4);
    expect(derivedValue(form.skills[0]?.passive ?? own)).toBe(18);
  });

  it("leaves the rest of the character's numbers alone", () => {
    const form = polymorphedDerived(derived, GIANT_APE, calm, ruled);

    expect(form.armorClass).toBe(derived.armorClass);
    expect(form.skills.map((skill) => skill.ref)).toEqual(derived.skills.map((skill) => skill.ref));
  });
});
