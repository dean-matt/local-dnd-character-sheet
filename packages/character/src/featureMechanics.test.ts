import { describe, expect, it } from "vitest";
import { FEATURE_MECHANICS } from "./featureMechanicRecords.ts";
import { featureMechanicsKey, featureMechanicsSchema } from "./featureMechanics.ts";
import { SUBCLASS_NAMES } from "./heldFeatures.ts";

describe("featureMechanicsSchema", () => {
  it("accepts a feature's mechanics and a narrative mark, and no other shape", () => {
    const ref = { name: "Ambidextrous", source: "PHB" };
    expect(featureMechanicsSchema.safeParse({ ref, narrative: true }).success).toBe(true);
    expect(featureMechanicsSchema.safeParse({ ref }).success).toBe(false);
    expect(featureMechanicsSchema.safeParse({ ref, mechanics: [], narrative: true }).success).toBe(
      false,
    );
  });

  it("refuses rules prose in a record", () => {
    const ref = { name: "Alert", source: "PHB" };
    const mechanics = [{ kind: "bonus", target: "initiative", value: 5, text: "You gain..." }];
    expect(featureMechanicsSchema.safeParse({ ref, mechanics }).success).toBe(false);
  });

  it("refuses a repeated target and a proficiency bonus off initiative", () => {
    const ref = { name: "Alert", source: "PHB" };
    const bonus = (target: string, value: number | string) => ({
      kind: "bonus",
      target,
      value,
    });
    const parse = (mechanics: unknown[]) => featureMechanicsSchema.safeParse({ ref, mechanics });
    expect(parse([bonus("walk", 10), bonus("walk", 5)]).success).toBe(false);
    expect(parse([bonus("walk", "proficiency")]).success).toBe(false);
    expect(parse([bonus("initiative", "proficiency"), bonus("walk", 10)]).success).toBe(true);
  });

  it("refuses a spell mechanic that adds nothing, dice with a bonus, or a minimum on dice", () => {
    const ref = { name: "Agonizing Blast", source: "PHB" };
    const parse = (extra: object) =>
      featureMechanicsSchema.safeParse({
        ref,
        mechanics: [{ kind: "spellDamage", on: "damage", ...extra }],
      }).success;
    expect(parse({ bonus: "cha" })).toBe(true);
    expect(parse({ dice: "1d8" })).toBe(true);
    expect(parse({})).toBe(false);
    expect(parse({ dice: "1d8", bonus: 2 })).toBe(false);
    expect(parse({ bonus: 2, atLeastOne: true })).toBe(false);
  });

  it("refuses a proficiency mechanic that grants nothing, and one naming an unknown ability", () => {
    const ref = { name: "Bonus Proficiency", source: "PHB" };
    const parse = (mechanic: object) =>
      featureMechanicsSchema.safeParse({ ref, mechanics: [mechanic] }).success;
    expect(parse({ kind: "proficiency" })).toBe(false);
    expect(parse({ kind: "proficiency", armor: ["heavy"] })).toBe(true);
    expect(parse({ kind: "proficiency", savingThrows: ["luck"] })).toBe(false);
    expect(parse({ kind: "halfProficiency", abilities: ["str"], rounding: "up" })).toBe(true);
    expect(parse({ kind: "halfProficiency", abilities: [], rounding: "up" })).toBe(false);
  });

  it("refuses a pick that cannot carry what it states", () => {
    const ref = { name: "Expertise", source: "PHB" };
    const parse = (pick: object) =>
      featureMechanicsSchema.safeParse({ ref, mechanics: [{ kind: "pick", count: 1, ...pick }] })
        .success;
    expect(parse({ fields: ["expertise"] })).toBe(true);
    expect(parse({ fields: ["skills"], expertise: true })).toBe(true);
    expect(parse({ fields: ["languages"], expertise: true })).toBe(false);
    expect(parse({ fields: ["skills"], types: ["gaming"] })).toBe(false);
    expect(parse({ fields: ["tools"], types: ["gaming"] })).toBe(true);
    expect(parse({ fields: [] })).toBe(false);
    expect(parse({ fields: ["savingThrows"], from: ["int", "cha"] })).toBe(true);
    expect(parse({ fields: ["savingThrows"], from: ["int", "luck"] })).toBe(false);
    expect(parse({ fields: ["savingThrows"] })).toBe(false);
    expect(parse({ fields: ["savingThrows", "skills"], from: ["int"] })).toBe(false);
    expect(parse({ fields: ["savingThrows"], from: ["int"], ifProficientIn: "wis" })).toBe(true);
    expect(parse({ fields: ["skills"], from: ["arcana"], ifProficientIn: "wis" })).toBe(false);
    expect(parse({ fields: ["weapons"], from: ["dagger"], monkWeapon: true })).toBe(true);
    expect(parse({ fields: ["weapons"] })).toBe(false);
    expect(parse({ fields: ["tools"], from: ["dagger"], monkWeapon: true })).toBe(false);
    expect(parse({ fields: ["skills"], from: ["arcana"], orAny: ["languages"] })).toBe(true);
    expect(parse({ fields: ["skills"], orAny: ["languages"] })).toBe(false);
    expect(parse({ fields: ["skills"], count: 0, moreAt: [10] })).toBe(true);
    expect(parse({ fields: ["skills"], count: 0 })).toBe(false);
  });

  it("refuses a defense mechanic that grants nothing, and an offeredBy that is not a feature key", () => {
    const ref = { name: "Bear", source: "PHB" };
    const parse = (record: object) => featureMechanicsSchema.safeParse({ ref, ...record }).success;
    const mechanics = (defense: object) => ({ mechanics: [{ kind: "defense", ...defense }] });
    expect(parse(mechanics({}))).toBe(false);
    expect(parse(mechanics({ immune: ["poison"] }))).toBe(true);
    expect(parse({ ...mechanics({ resist: ["fire"] }), offeredBy: ref })).toBe(false);
  });

  it("refuses a roll mechanic with both or neither of advantage and a bonus, or one off its roll", () => {
    const ref = { name: "Brave", source: "PHB" };
    const parse = (roll: object) =>
      featureMechanicsSchema.safeParse({ ref, mechanics: [{ kind: "roll", ...roll }] }).success;
    expect(parse({ roll: "save", advantage: true })).toBe(true);
    expect(parse({ roll: "save", bonus: 3 })).toBe(true);
    expect(parse({ roll: "save" })).toBe(false);
    expect(parse({ roll: "save", advantage: true, bonus: 3 })).toBe(false);
    expect(parse({ roll: "check", skills: ["stealth"], advantage: true })).toBe(true);
    expect(parse({ roll: "save", skills: ["stealth"], advantage: true })).toBe(false);
    expect(parse({ roll: "initiative", abilities: ["dex"], advantage: true })).toBe(false);
    expect(parse({ roll: "check", skills: ["stealth"], bonus: 10 })).toBe(true);
    expect(parse({ roll: "check", abilities: ["int"], bonus: 2 })).toBe(true);
    expect(parse({ roll: "check", bonus: 2 })).toBe(false);
    expect(parse({ roll: "initiative", bonus: 2 })).toBe(false);
  });

  it("refuses a restore of nothing, a multiplied die, or a scale it cannot replace", () => {
    const ref = { name: "Second Wind", source: "PHB" };
    const parse = (restore: object) =>
      featureMechanicsSchema.safeParse({ ref, mechanics: [{ kind: "heal", ...restore }] }).success;
    expect(parse({ dice: "1d10", bonus: ["level"] })).toBe(true);
    expect(parse({})).toBe(false);
    expect(parse({ dice: "1d10", times: 2 })).toBe(false);
    expect(parse({ bonus: [5], scales: [{ level: 10, bonus: 10 }] })).toBe(true);
    expect(parse({ bonus: ["level"], scales: [{ level: 10, bonus: 10 }] })).toBe(false);
    expect(parse({ dice: { column: "martial_arts" }, scales: [{ level: 10, dice: "2d8" }] })).toBe(
      false,
    );
    expect(parse({ dice: "1d8", scales: [{ level: 10, dice: "2d8", bonus: 1 }] })).toBe(false);
  });

  it("refuses a uses scale that replaces nothing, a count it cannot replace, or a multiplied number count", () => {
    const ref = { name: "Action Surge", source: "PHB" };
    const parse = (...mechanics: object[]) =>
      featureMechanicsSchema.safeParse({
        ref,
        mechanics: mechanics.map((uses) => ({ kind: "uses", reset: "short", ...uses })),
      }).success;
    expect(parse({ count: 1, scales: [{ level: 17, count: 2 }] })).toBe(true);
    expect(parse({ count: "cha", scales: [{ level: 5, reset: "long" }] })).toBe(true);
    expect(parse({ count: 1, scales: [{ level: 17 }] })).toBe(false);
    expect(parse({ count: "cha", scales: [{ level: 5, count: 2 }] })).toBe(false);
    expect(parse({ count: 1 }, { count: 2 })).toBe(false);
    expect(parse({ count: "proficiency", times: 2 })).toBe(true);
    expect(parse({ count: 2, times: 2 })).toBe(false);
    expect(parse({ count: 1 }, { count: 1, part: "conjuring" })).toBe(true);
    expect(parse({ count: 1, part: "conjuring" }, { count: 1, part: "conjuring" })).toBe(false);
  });

  it("refuses a turn mechanic that changes nothing or more than one thing, or a pact count off attacks", () => {
    const ref = { name: "Extra Attack", source: "PHB" };
    const parse = (turn: object) =>
      featureMechanicsSchema.safeParse({ ref, mechanics: [{ kind: "turn", ...turn }] }).success;
    expect(parse({ attacks: 2 })).toBe(true);
    expect(parse({ attacks: 2, pact: true })).toBe(true);
    expect(parse({ action: true })).toBe(true);
    expect(parse({ bonusAction: ["Dash"] })).toBe(true);
    expect(parse({})).toBe(false);
    expect(parse({ attacks: 1 })).toBe(false);
    expect(parse({ attacks: 2, action: true })).toBe(false);
    expect(parse({ action: true, pact: true })).toBe(false);
    expect(parse({ bonusAction: ["Attack"] })).toBe(false);
  });

  it("refuses a die that is not offered, a scaled bonus, and a bonus after the roll that is not a number", () => {
    const ref = { name: "Homing Strikes", source: "TCE" };
    const parse = (mechanic: object) =>
      featureMechanicsSchema.safeParse({ ref, mechanics: [{ kind: "attack", ...mechanic }] })
        .success;
    expect(parse({ dice: "1d6", option: "after a miss" })).toBe(true);
    expect(parse({ dice: "1d6", afterRoll: true, option: "after a miss" })).toBe(true);
    expect(parse({ attack: 10, afterRoll: true, option: "after a miss" })).toBe(true);
    expect(parse({ dice: "1d6" })).toBe(false);
    expect(parse({ attack: 10, afterRoll: true })).toBe(false);
    expect(parse({ attack: "str", afterRoll: true, option: "after a miss" })).toBe(false);
    expect(parse({ dice: "1d6", attack: 1, option: "after a miss" })).toBe(false);
    expect(parse({ attack: 1, scales: [{ level: 5, dice: "1d8" }], option: "x" })).toBe(false);
  });

  it("refuses a dc naming more or fewer than one of an ability, a spell and a fixed number, a one-entry ability list, or a second dc", () => {
    const ref = { name: "Ki", source: "PHB" };
    const parse = (...mechanics: object[]) =>
      featureMechanicsSchema.safeParse({ ref, mechanics }).success;
    expect(parse({ kind: "dc", ability: "wis" })).toBe(true);
    expect(parse({ kind: "dc", ability: ["str", "dex"] })).toBe(true);
    expect(parse({ kind: "dc", spell: "Cleric" })).toBe(true);
    expect(parse({ kind: "dc", fixed: 14 })).toBe(true);
    expect(parse({ kind: "dc" })).toBe(false);
    expect(parse({ kind: "dc", fixed: 14, ability: "wis" })).toBe(false);
    expect(parse({ kind: "dc", fixed: 14, spell: "Cleric" })).toBe(false);
    expect(parse({ kind: "dc", fixed: 0 })).toBe(false);
    expect(parse({ kind: "dc", fixed: 14.5 })).toBe(false);
    expect(parse({ kind: "dc", ability: "wis", spell: "Cleric" })).toBe(false);
    expect(parse({ kind: "dc", ability: ["str"] })).toBe(false);
    expect(parse({ kind: "dc", ability: "wis" }, { kind: "dc", spell: "Cleric" })).toBe(false);
  });

  it("keeps every committed record valid and keyed once", () => {
    for (const entry of FEATURE_MECHANICS)
      expect(featureMechanicsSchema.parse(entry)).toEqual(entry);
    const keys = FEATURE_MECHANICS.map(featureMechanicsKey);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("records the spells a domain, oath or circle grants, and Divine Domain and Sacred Oath", () => {
    const spells = (name: string, source: string) =>
      FEATURE_MECHANICS.some(
        ({ ref, mechanics }) =>
          ref.name === name &&
          ref.source === source &&
          mechanics?.some((mechanic) => mechanic.kind === "spells"),
      );
    for (const [name, source] of [
      ["Life Domain", "PHB"],
      ["Oath Spells", "XGE"],
      ["Circle Spells", "TCE"],
      ["Divine Domain", "PHB"],
      ["Sacred Oath", "PHB"],
    ] as const)
      expect(spells(name, source)).toBe(true);
  });

  it("resolves every subclass feature's short name to the full subclass name", () => {
    for (const { ref } of FEATURE_MECHANICS)
      if ("subclass" in ref && ref.subclass)
        expect(SUBCLASS_NAMES.has(`${ref.subclass.shortName}|${ref.subclass.source}`)).toBe(true);
  });

  it("records the Eberron and Ravenloft 2024 features' own mechanics, and leaves a feat's row grants out", () => {
    const record = (name: string, source: string) =>
      FEATURE_MECHANICS.find(({ ref }) => ref.name === name && ref.source === source);
    expect(record("Flash of Genius", "EFA")?.mechanics).toEqual([
      { kind: "uses", count: "int", reset: "long" },
    ]);
    expect(record("Shifting (Swiftstride)", "EFA")?.mechanics).toContainEqual({
      kind: "speed",
      bonus: 10,
      while: "active",
    });
    expect(record("Aberrant Anatomy", "RHW")?.narrative).toBe(true);
  });

  it("keeps the narrative mark on features whose healing is a table result or an event, unless a save DC replaces it", () => {
    const restores = (name: string, source: string) => [
      ...new Set(
        FEATURE_MECHANICS.filter(({ ref }) => ref.name === name && ref.source === source).flatMap(
          ({ narrative, mechanics = [] }) => [
            ...(narrative ? ["narrative"] : []),
            ...mechanics.filter(({ kind }) => kind === "heal" || kind === "tempHp"),
          ],
        ),
      ),
    ];
    expect(restores("Gift of the Protectors", "TCE")).toEqual(["narrative"]);
    expect(restores("Wild Magic Surge", "PHB")).toEqual(["narrative"]);
    // Its save DC replaces the mark, and it records no restore.
    expect(restores("Wild Surge", "TCE")).toEqual([]);
  });

  it("refuses all hit points without another creature, or beside dice", () => {
    const ref = { name: "X", source: "PHB" };
    const parse = (mechanic: object) =>
      featureMechanicsSchema.safeParse({ ref, mechanics: [mechanic] }).success;
    expect(parse({ kind: "heal", all: true, others: true })).toBe(true);
    expect(parse({ kind: "heal", all: true })).toBe(false);
    expect(parse({ kind: "heal", all: true, others: true, dice: "1d4" })).toBe(false);
    expect(parse({ kind: "heal", bonus: [1], bonusAtLeast: 1 })).toBe(true);
    expect(parse({ kind: "heal", dice: "1d4", bonusAtLeast: 1 })).toBe(false);
  });

  it("takes an amount per spell level only on a spell's kill, and a Necromancy bonus only beside it", () => {
    const ref = { name: "X", source: "PHB" };
    const parse = (mechanic: object) =>
      featureMechanicsSchema.safeParse({ ref, mechanics: [{ kind: "heal", ...mechanic }] }).success;
    expect(parse({ bonus: [2], per: "spellLevel", necromancy: 3, on: "spellKill" })).toBe(true);
    expect(parse({ bonus: [2], per: "spellLevel" })).toBe(false);
    expect(parse({ bonus: [2], on: "spellKill" })).toBe(false);
    expect(parse({ bonus: [2], per: "slotLevel", necromancy: 3 })).toBe(false);
    expect(parse({ dice: "1d4", per: "spellLevel", necromancy: 3, on: "spellKill" })).toBe(false);
  });
});

describe("the mechanics a spell's ongoing effect records", () => {
  const ref = { name: "Haste", source: "PHB" };
  const parse = (mechanic: object) =>
    featureMechanicsSchema.safeParse({ ref, mechanics: [mechanic] }).success;

  it("refuses an armor class mechanic that adds and sets a minimum, adds nothing, or limits a minimum", () => {
    expect(parse({ kind: "armorClass", minimum: 16 })).toBe(true);
    expect(parse({ kind: "armorClass", value: 2 })).toBe(true);
    expect(parse({ kind: "armorClass", value: 2, minimum: 16 })).toBe(false);
    expect(parse({ kind: "armorClass" })).toBe(false);
    expect(parse({ kind: "armorClass", minimum: 16, when: "armor" })).toBe(false);
  });

  it("accepts a doubled speed, and a size moved one step either way and no further", () => {
    expect(parse({ kind: "speed", double: true })).toBe(true);
    expect(parse({ kind: "size", change: 1 })).toBe(true);
    expect(parse({ kind: "size", change: -1 })).toBe(true);
    expect(parse({ kind: "size", change: 2 })).toBe(false);
  });

  it("takes a size set to its least, never with a step as well", () => {
    expect(parse({ kind: "size", atLeast: "large" })).toBe(true);
    expect(parse({ kind: "size", atLeast: "large", change: 1 })).toBe(false);
    expect(parse({ kind: "size" })).toBe(false);
  });

  it("holds a speed while an effect does not run only on a feature whose effect starts", () => {
    const speed = { kind: "speed", fly: 60, while: "inactive" };
    expect(parse(speed)).toBe(false);
    expect(
      featureMechanicsSchema.safeParse({ ref, mechanics: [{ kind: "active" }, speed] }).success,
    ).toBe(true);
  });

  it("takes dice on a save, any check or initiative, naming when, and refuses them on a death save or unconditioned", () => {
    expect(parse({ kind: "roll", roll: "save", dice: "1d4", against: "any save" })).toBe(true);
    expect(parse({ kind: "roll", roll: "check", dice: "1d4", against: "one check" })).toBe(true);
    expect(parse({ kind: "roll", roll: "check", dice: "1d4" })).toBe(false);
    expect(parse({ kind: "roll", roll: "initiative", dice: "1d8", against: "always" })).toBe(true);
    expect(parse({ kind: "roll", roll: "deathSave", dice: "1d4", against: "always" })).toBe(false);
  });

  it("takes a limited extra action as a turn mechanic of its own", () => {
    expect(
      parse({ kind: "turn", limitedAction: { only: ["Dash"], unless: "hasteAnyAction" } }),
    ).toBe(true);
    expect(parse({ kind: "turn", limitedAction: { only: [] } })).toBe(false);
    expect(parse({ kind: "turn", action: true, limitedAction: { only: ["Dash"] } })).toBe(false);
  });

  it("holds a classic subclass feature's record under the remade class, floored at its 3rd level", () => {
    const levels = (name: string) =>
      FEATURE_MECHANICS.flatMap(({ ref }) =>
        ref.name === name && "className" in ref ? [`${ref.classSource}:${ref.level}`] : [],
      ).sort();
    expect(levels("Visions of the Past")).toEqual(["PHB:17", "XPHB:17"]);
    expect(levels("Symbiotic Entity")).toEqual(["PHB:2", "XPHB:3"]);
  });
});
