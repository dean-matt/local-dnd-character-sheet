import { describe, expect, it } from "vitest";
import type { CharacterDerived } from "./characterDerived.ts";
import {
  damagedState,
  deathSaveRolledState,
  deathSaveStatus,
  defaultCharacterState,
  healedState,
  hitDieSpendNotation,
  hitDieSpentState,
  holdsNonmagicalDefense,
  polymorphEndedState,
  polymorphedState,
} from "./index.ts";

const sheet = { hitPointMaximum: { computed: 20, manual: 30, terms: [] } };

const grant = (name: string, from: string) => ({ name, from: [from] });

const defended = {
  ...sheet,
  defenses: {
    computed: {
      resistances: [grant("slashing", "Rage"), grant("fire", "Tiefling")],
      damageImmunities: [grant("fire", "Ring of Fire Immunity")],
      conditionImmunities: [],
      vulnerabilities: [grant("cold", "Curse"), grant("slashing", "Curse")],
      resistanceChoice: null,
    },
    manual: null,
    terms: [],
  },
  startableFeatures: [
    { name: "Bladesong", source: "TCE", endsOn: ["incapacitated" as const], blockedBy: null },
    { name: "Empty Body", source: "PHB", endsOn: [], blockedBy: null },
  ],
};

const unhurt = {
  edition: "classic" as const,
  houseRules: {},
  addedDefenses: {
    resistances: ["acid"],
    damageImmunities: ["poison"],
    conditionImmunities: ["poison"],
  },
};

const state = (current: number | null) => ({
  ...defaultCharacterState(),
  hitPoints: { current, temporary: 0 },
});

const wolf = (current: number, own: number | null = 20) => ({
  ...state(own),
  wildShape: { name: "Wolf", source: "MM", hitPoints: { current, maximum: 11 } },
});

describe("damagedState", () => {
  const bless = { spell: { name: "Bless", source: "XPHB" }, level: 1 };

  it("ends concentration in the same state when the damage leaves 0 hit points", () => {
    const held = { ...state(5), concentration: bless };
    expect(damagedState(unhurt, defended, held, 5).state).toMatchObject({
      hitPoints: { current: 0 },
      concentration: null,
    });
    expect(damagedState(unhurt, defended, held, 4).state.concentration).toEqual(bless);
  });

  it("ends a rage and each effect incapacitation ends when the damage leaves 0 hit points", () => {
    const raging = {
      ...state(5),
      activeEffects: [{ name: "Rage" }, { name: "Bladesong" }, { name: "Empty Body" }],
    };
    expect(damagedState(unhurt, defended, raging, 5).state).toMatchObject({
      hitPoints: { current: 0 },
      activeEffects: [{ name: "Empty Body" }],
    });
    expect(damagedState(unhurt, defended, raging, 4).state.activeEffects).toEqual(
      raging.activeEffects,
    );
  });

  it.each([
    [undefined, 11, []],
    ["slashing", 10, ["resistance", "vulnerability"]],
    ["fire", 0, ["immunity"]],
    ["cold", 22, ["vulnerability"]],
    ["acid", 5, ["resistance"]],
    ["poison", 0, ["immunity"]],
    ["thunder", 11, []],
  ])("meets %s damage with the defenses the sheet shows", (type, amount, applied) => {
    const after = damagedState(unhurt, defended, state(null), 11, { type });
    expect(after).toMatchObject({ amount, applied });
    expect(after.state.hitPoints.current).toBe(amount === 0 ? null : 30 - amount);
  });

  describe("a resistance to nonmagical damage", () => {
    const stoneskin = {
      ...defended,
      defenses: {
        ...defended.defenses,
        computed: {
          ...defended.defenses.computed,
          resistances: [
            grant("nonmagical bludgeoning", "Stoneskin"),
            grant("nonmagical piercing", "Stoneskin"),
            grant("nonmagical slashing", "Stoneskin"),
          ],
          damageImmunities: [] as ReturnType<typeof grant>[],
          vulnerabilities: [] as ReturnType<typeof grant>[],
        },
      },
    };
    const gaseous = {
      ...stoneskin,
      defenses: {
        ...stoneskin.defenses,
        computed: {
          ...stoneskin.defenses.computed,
          resistances: [grant("nonmagical", "Gaseous Form")],
        },
      },
    };
    const taken = (derived: typeof defended, type: string, magical?: boolean) =>
      damagedState(unhurt, derived, state(null), 11, { type, magical }).amount;

    it("halves nonmagical damage of its types and no other", () => {
      expect(taken(stoneskin, "slashing")).toBe(5);
      expect(taken(stoneskin, "fire")).toBe(11);
    });

    it("leaves magical damage whole", () => {
      expect(taken(stoneskin, "slashing", true)).toBe(11);
    });

    it("halves nonmagical damage of every type where it names none", () => {
      expect(taken(gaseous, "fire")).toBe(5);
      expect(taken(gaseous, "fire", true)).toBe(11);
    });

    it("is told from a plain resistance, which magical damage meets too", () => {
      expect(holdsNonmagicalDefense(unhurt, stoneskin)).toBe(true);
      expect(holdsNonmagicalDefense(unhurt, defended)).toBe(false);
      const byHand = {
        ...unhurt,
        addedDefenses: { ...unhurt.addedDefenses, resistances: ["nonmagical piercing"] },
      };
      expect(holdsNonmagicalDefense(byHand, defended)).toBe(true);
      expect(damagedState(byHand, defended, state(null), 11, { type: "piercing" }).amount).toBe(5);
      expect(taken(defended, "acid", true)).toBe(5);
    });
  });

  it("counts two death save failures for a critical hit at 0", () => {
    const down = state(0);
    expect(damagedState(unhurt, defended, down, 3).state.deathSaves.failures).toBe(1);
    expect(
      damagedState(unhurt, defended, down, 3, { critical: true }).state.deathSaves.failures,
    ).toBe(2);
  });

  it("lets temporary hit points absorb the adjusted amount", () => {
    const held = { ...state(30), hitPoints: { current: 30, temporary: 4 } };
    expect(damagedState(unhurt, defended, held, 11, { type: "acid" }).state.hitPoints).toEqual({
      current: 29,
      temporary: 0,
    });
  });

  it("kills outright on massive damage past the maximum the sheet shows", () => {
    expect(damagedState(unhurt, defended, state(5), 34).outcome).toBe("dying");
    const { state: after, outcome } = damagedState(unhurt, defended, state(5), 35);
    expect(outcome).toBe("dead");
    expect(after.deathSaves).toEqual({ successes: 0, failures: 3 });
  });

  it("leaves massive damage dying under noInstantDeath", () => {
    const rules = { ...unhurt, houseRules: { noInstantDeath: true } };
    const { state: after, outcome } = damagedState(rules, defended, state(5), 35);
    expect(outcome).toBe("dying");
    expect(after.hitPoints).toEqual({ current: 0, temporary: 0 });
  });

  it("lands on a Wild Shape form's hit points, leaving the character's own", () => {
    const after = damagedState(unhurt, defended, wolf(11), 4).state;
    expect(after.wildShape?.hitPoints).toEqual({ current: 7, maximum: 11 });
    expect(after.hitPoints.current).toBe(20);
  });

  it("lets temporary hit points absorb damage before the form", () => {
    const held = { ...wolf(11), hitPoints: { current: 20, temporary: 3 } };
    const after = damagedState(unhurt, defended, held, 5).state;
    expect(after.hitPoints).toEqual({ current: 20, temporary: 0 });
    expect(after.wildShape?.hitPoints?.current).toBe(9);
  });

  it("reverts at 0 and carries the damage past the form over", () => {
    const { state: after, outcome } = damagedState(unhurt, defended, wolf(1), 10);
    expect(after.wildShape).toBeNull();
    expect(after.hitPoints.current).toBe(11);
    expect(outcome).toBe("conscious");
    expect(damagedState(unhurt, defended, wolf(4), 4).state).toMatchObject({
      wildShape: null,
      hitPoints: { current: 20 },
    });
  });

  it("leaves the character at 0 where the excess reaches it", () => {
    const held = {
      ...wolf(2, 5),
      concentration: { spell: { name: "Bless", source: "PHB" }, level: 1 },
    };
    const { state: after, outcome } = damagedState(unhurt, defended, held, 8);
    expect(outcome).toBe("dying");
    expect(after).toMatchObject({
      wildShape: null,
      hitPoints: { current: 0 },
      concentration: null,
    });
  });

  it("lands on the character for a form with no counted hit points", () => {
    const held = { ...state(20), wildShape: { name: "Wolf", source: "MM" } };
    const after = damagedState(unhurt, defended, held, 4).state;
    expect(after.hitPoints.current).toBe(16);
    expect(after.wildShape).toEqual({ name: "Wolf", source: "MM" });
  });
});

describe("polymorph", () => {
  const ape = { name: "Giant Ape", source: "MM" };
  const modern = { ...unhurt, edition: "one" as const };

  it("gives a classic form the monster's hit points as its own pool", () => {
    expect(polymorphedState(unhurt, state(20), ape, 157)).toMatchObject({
      polymorph: { ...ape, hitPoints: { current: 157, maximum: 157 } },
      hitPoints: { current: 20, temporary: 0 },
    });
  });

  it("gives a 2024 character the monster's hit points as temporary ones, keeping their own", () => {
    const held = { ...state(20), hitPoints: { current: 20, temporary: 5 } };
    expect(polymorphedState(modern, held, ape, 157)).toMatchObject({
      polymorph: ape,
      hitPoints: { current: 20, temporary: 157 },
    });
    expect(polymorphedState(modern, held, ape, 157).polymorph).not.toHaveProperty("hitPoints");
  });

  it("counts no hit points for a monster that prints no plain number", () => {
    expect(polymorphedState(unhurt, state(20), ape, null).polymorph).toEqual(ape);
    expect(polymorphedState(modern, state(20), ape, null).hitPoints.temporary).toBe(0);
  });

  it("leaves a 2024 character's own temporary hit points to a form that granted none", () => {
    const held = { ...state(20), hitPoints: { current: 20, temporary: 5 } };
    const shaped = polymorphedState(modern, held, ape, null);
    expect(damagedState(modern, defended, shaped, 5).state).toMatchObject({
      polymorph: ape,
      hitPoints: { current: 20, temporary: 0 },
    });
    expect(polymorphEndedState(shaped).hitPoints.temporary).toBe(5);
  });

  it("lands classic damage and healing on the form, ending it at 0 and carrying the rest over", () => {
    const shaped = polymorphedState(unhurt, state(20), ape, 10);
    expect(damagedState(unhurt, defended, shaped, 4).state).toMatchObject({
      polymorph: { hitPoints: { current: 6 } },
      hitPoints: { current: 20 },
    });
    const hurt = damagedState(unhurt, defended, shaped, 4).state;
    expect(healedState(sheet, hurt, 50).state.polymorph?.hitPoints?.current).toBe(10);
    const { state: after, outcome } = damagedState(unhurt, defended, shaped, 13);
    expect(after).toMatchObject({ polymorph: null, hitPoints: { current: 17 } });
    expect(outcome).toBe("conscious");
  });

  it("ends a classic form on a Wild Shape and carries the rest to the beast", () => {
    const shaped = { ...wolf(11), polymorph: { ...ape, hitPoints: { current: 2, maximum: 10 } } };
    expect(damagedState(unhurt, defended, shaped, 5).state).toMatchObject({
      polymorph: null,
      wildShape: { hitPoints: { current: 8 } },
      hitPoints: { current: 20 },
    });
  });

  it("ends a 2024 Polymorph when its temporary hit points run out, carrying the rest over", () => {
    const shaped = polymorphedState(modern, state(20), ape, 10);
    expect(damagedState(modern, defended, shaped, 4).state).toMatchObject({
      polymorph: ape,
      hitPoints: { current: 20, temporary: 6 },
    });
    expect(damagedState(modern, defended, shaped, 13).state).toMatchObject({
      polymorph: null,
      hitPoints: { current: 17, temporary: 0 },
    });
    expect(damagedState(modern, defended, shaped, 10).state.polymorph).toBeNull();
  });

  it("keeps a 2024 True Polymorph past its temporary hit points", () => {
    const form = { ...ape, spell: "True Polymorph" as const };
    const shaped = polymorphedState(modern, state(20), form, 10);
    expect(damagedState(modern, defended, shaped, 13).state).toMatchObject({
      polymorph: form,
      hitPoints: { current: 17, temporary: 0 },
    });
  });

  it("clears a 2024 form's temporary hit points when it ends, and leaves a classic character's", () => {
    const modernShaped = polymorphedState(modern, state(12), ape, 10);
    expect(polymorphEndedState(modernShaped)).toMatchObject({
      polymorph: null,
      hitPoints: { current: 12, temporary: 0 },
    });
    const held = {
      ...polymorphedState(unhurt, state(12), ape, 10),
      hitPoints: { current: 12, temporary: 4 },
    };
    expect(polymorphEndedState(held)).toMatchObject({
      polymorph: null,
      hitPoints: { current: 12, temporary: 4 },
    });
  });

  it("heals a 2024 character's own hit points, leaving the temporary ones", () => {
    const shaped = polymorphedState(modern, state(12), ape, 10);
    expect(healedState(sheet, shaped, 5).state.hitPoints).toEqual({ current: 17, temporary: 10 });
  });
});

describe("healedState", () => {
  it("heals up to the maximum the sheet shows", () => {
    expect(healedState(sheet, state(5), 24).state.hitPoints.current).toBe(29);
    expect(healedState(sheet, state(5), 25).state.hitPoints.current).toBeNull();
  });

  it("heals a Wild Shape form up to its maximum, leaving the character's own", () => {
    const after = healedState(sheet, wolf(3, 12), 5).state;
    expect(after.wildShape?.hitPoints).toEqual({ current: 8, maximum: 11 });
    expect(after.hitPoints.current).toBe(12);
    expect(healedState(sheet, wolf(3), 50).state.wildShape?.hitPoints?.current).toBe(11);
  });
});

const dying = (successes: number, failures: number) => ({
  ...state(0),
  deathSaves: { successes, failures },
});

describe("deathSaveStatus", () => {
  it.each([
    [state(1), undefined],
    [dying(2, 2), "dying"],
    [dying(3, 0), "stable"],
    [dying(0, 3), "dead"],
    [dying(3, 3), "dead"],
  ])("reads %j as %s", (at, status) => {
    expect(deathSaveStatus(sheet, at)).toBe(status);
  });
});

describe("deathSaveRolledState", () => {
  it.each([
    [10, { successes: 1, failures: 0 }, "dying"],
    [9, { successes: 0, failures: 1 }, "dying"],
    [1, { successes: 0, failures: 2 }, "dying"],
  ])("records a %i as %j", (roll, deathSaves, outcome) => {
    expect(deathSaveRolledState(sheet, dying(0, 0), roll)).toEqual({
      state: dying(deathSaves.successes, deathSaves.failures),
      outcome,
    });
  });

  it("stores the third success as three, where deathSave clears both counts", () => {
    const { state: after, outcome } = deathSaveRolledState(sheet, dying(2, 2), 15);
    expect(outcome).toBe("stable");
    expect(after.deathSaves).toEqual({ successes: 3, failures: 0 });
  });

  it("brings a 20 up to 1 hit point with both counts cleared", () => {
    const { state: after, outcome } = deathSaveRolledState(sheet, dying(1, 2), 20);
    expect(outcome).toBe("conscious");
    expect(after.hitPoints.current).toBe(1);
    expect(after.deathSaves).toEqual({ successes: 0, failures: 0 });
  });

  it("writes null for a 20 when the maximum is 1", () => {
    const one = { hitPointMaximum: { computed: 1, manual: null, terms: [] } };
    expect(deathSaveRolledState(one, dying(0, 0), 20).state.hitPoints.current).toBeNull();
  });
});

describe("hitDieSpentState", () => {
  const total = (computed: number) => ({ computed, manual: null, terms: [] });
  const con = (modifier: number, hitDieFloor = 0) => ({
    ...sheet,
    hitDieFloor,
    hitDieConditions: [],
    hitDice: [
      { die: 8 as const, total: total(3) },
      { die: 6 as const, total: total(1) },
    ],
    spellSlots: [],
    pactSlots: null,
    classResources: [],
    abilityModifiers: { con: total(modifier) } as never,
  });
  const held = (current: number | null, d8 = 2) => ({
    ...state(current),
    hitDice: [
      { die: 8 as const, total: 3, remaining: d8 },
      { die: 6 as const, total: 1, remaining: 1 },
    ],
  });

  it("heals the roll plus the modifier and lowers that pool by one", () => {
    const spent = hitDieSpentState({ edition: "classic" }, con(2), held(10), 8, 5);
    expect(spent?.regained).toBe(7);
    expect(spent?.state.hitPoints.current).toBe(17);
    expect(spent?.state.hitDice.map((pool) => pool.remaining)).toEqual([1, 1]);
  });

  it("floors at 0 for classic and 1 for 2024", () => {
    expect(hitDieSpentState({ edition: "classic" }, con(-4), held(10), 8, 2)?.regained).toBe(0);
    expect(hitDieSpentState({ edition: "one" }, con(-4), held(10), 8, 2)?.regained).toBe(1);
  });

  it("raises the regained hit points to the floor a held feature sets", () => {
    expect(hitDieSpentState({ edition: "classic" }, con(2, 4), held(10), 8, 1)?.regained).toBe(4);
    expect(hitDieSpentState({ edition: "classic" }, con(2, 4), held(10), 8, 6)?.regained).toBe(8);
  });

  describe("under a stated condition", () => {
    const dodge: CharacterDerived["hitDieConditions"][number] = {
      feature: { name: "Dwarven Fortitude", source: "XGE" },
      when: "dodge",
      floor: 1,
      dice: null,
      bonus: 0,
      temporary: 0,
    };
    const meal = { ...dodge, when: "meal" as const, floor: 0, dice: "1d8", temporary: 3 };
    const vessel = { ...meal, when: "vessel" as const, dice: null, bonus: 3 };
    const held3 = (...conditions: (typeof dodge)[]) => ({
      ...con(-3),
      hitDieConditions: conditions,
    });
    const spend = (
      conditions: ("dodge" | "meal" | "vessel")[],
      terms = {},
      sheetHeld = held3(dodge, meal, vessel),
    ) =>
      hitDieSpentState({ edition: "classic" }, sheetHeld, held(10), 8, 1, { conditions, ...terms });

    it("raises the heal to the minimum only for the spend that states it", () => {
      expect(spend(["dodge"])?.regained).toBe(1);
      expect(spend([])?.regained).toBe(0);
    });

    it("adds the extra dice rolled and the bonus once for the spend", () => {
      expect(spend(["meal"], { extra: 5 })?.regained).toBe(5);
      expect(spend(["vessel"])?.regained).toBe(3);
      expect(spend(["vessel", "meal"], { extra: 4 })?.regained).toBe(7);
      expect(spend(["vessel"], {}, held3(dodge))?.regained).toBe(0);
    });

    it("gives the temporary hit points only to a spend that states the condition, keeping any higher", () => {
      expect(spend(["meal"])?.state.hitPoints.temporary).toBe(3);
      expect(spend([])?.state.hitPoints.temporary).toBe(0);
      const padded = { ...held(10), hitPoints: { current: 10, temporary: 5 } };
      const kept = hitDieSpentState({ edition: "classic" }, held3(meal), padded, 8, 1, {
        conditions: ["meal"],
      });
      expect(kept?.state.hitPoints.temporary).toBe(5);
    });

    it("heals as it does with no condition stated", () => {
      expect(spend([], { extra: 5 })?.regained).toBe(0);
      expect(spend([])?.state).toEqual(
        hitDieSpentState({ edition: "classic" }, con(-3), held(10), 8, 1)?.state,
      );
    });

    it("rolls the extra dice and the bonuses of the stated conditions", () => {
      const sheet = held3(dodge, meal, vessel);
      expect(hitDieSpendNotation(sheet, 8, [])).toBe("1d8-3");
      expect(hitDieSpendNotation(sheet, 8, ["meal", "vessel"])).toBe("1d8+1d8");
      expect(
        hitDieSpendNotation({ ...con(1), hitDieConditions: sheet.hitDieConditions }, 8, [
          "meal",
          "vessel",
        ]),
      ).toBe("1d8+1d8+4");
    });
  });

  it("stops at the maximum and keeps temporary hit points", () => {
    const padded = { ...held(28), hitPoints: { current: 28, temporary: 3 } };
    const spent = hitDieSpentState({ edition: "classic" }, con(2), padded, 8, 8);
    expect(spent?.state.hitPoints).toEqual({ current: null, temporary: 3 });
  });

  it("clears the death saves when it heals from 0", () => {
    const dying = { ...held(0), deathSaves: { successes: 1, failures: 2 } };
    const spent = hitDieSpentState({ edition: "classic" }, con(2), dying, 8, 3);
    expect(spent?.state.deathSaves).toEqual({ successes: 0, failures: 0 });
  });

  it("spends nothing while a Wild Shape form with counted hit points stands", () => {
    const shaped = { ...held(10), wildShape: wolf(3).wildShape };
    expect(hitDieSpentState({ edition: "classic" }, con(2), shaped, 8, 5)).toBeUndefined();
  });

  it("spends nothing at maximum hit points", () => {
    expect(hitDieSpentState({ edition: "classic" }, con(2), held(null), 8, 5)).toBeUndefined();
    expect(hitDieSpentState({ edition: "classic" }, con(2), held(30), 8, 5)).toBeUndefined();
  });

  it("spends nothing from an empty pool, an unknown size or a dead character", () => {
    expect(hitDieSpentState({ edition: "classic" }, con(2), held(10, 0), 8, 5)).toBeUndefined();
    expect(hitDieSpentState({ edition: "classic" }, con(2), held(10), 12, 5)).toBeUndefined();
    const dead = { ...held(0), deathSaves: { successes: 0, failures: 3 } };
    expect(hitDieSpentState({ edition: "classic" }, con(2), dead, 8, 5)).toBeUndefined();
  });
});
