import { describe, expect, it } from "vitest";
import type { CharacterDefinition } from "./definition.ts";
import { featureSpellModifiers, optionSpellChoice } from "./featureSpellModifiers.ts";
import { spellBonuses, spellHealingDice, spellRoll } from "./spellCast.ts";
import { definition } from "./test/vex.ts";

const levelsOf = (
  className: string,
  source: string,
  count: number,
  subclass?: { name: string; source: string },
): CharacterDefinition => ({
  ...definition,
  feats: [],
  optionalFeatures: [],
  levels: Array.from({ length: count }, (_, index) => ({
    class: { name: className, source },
    ...(index === 0 && subclass ? { subclass } : {}),
  })),
});

const modifier = (ability: string) => (ability === "cha" ? 4 : ability === "wis" ? 3 : 1);

const BLAST = {
  name: "Eldritch Blast",
  level: 0,
  school: "V",
  damageDice: "1d10",
  damageTypes: ["force"],
};
const SACRED_FLAME = { name: "Sacred Flame", level: 0, school: "E", damageDice: "1d8" };

describe("featureSpellModifiers", () => {
  it("adds Agonizing Blast's Charisma modifier to Eldritch Blast alone, naming the feature", () => {
    const warlock = {
      ...levelsOf("Warlock", "PHB", 2),
      optionalFeatures: [{ featureType: "EI", ref: { name: "Agonizing Blast", source: "PHB" } }],
    } as CharacterDefinition;
    const held = featureSpellModifiers(warlock, modifier);
    expect(spellBonuses(held, BLAST, "damage", 0)).toEqual([
      { source: "Agonizing Blast", bonus: 4, dice: null, offer: null },
    ]);
    expect(spellBonuses(held, { ...BLAST, name: "Fire Bolt" }, "damage", 0)).toEqual([]);
  });

  describe("Agonizing Blast (XPHB)", () => {
    const WARLOCK = { name: "Warlock", source: "XPHB" };
    const taking = (spell?: string) => ({
      featureType: "EI",
      ref: { name: "Agonizing Blast", source: "XPHB" },
      grantedBy: { kind: "class" as const, ref: WARLOCK },
      ...(spell && { spell: { name: spell, source: "XPHB" } }),
    });
    const warlock = (...takings: ReturnType<typeof taking>[]) =>
      ({ ...levelsOf("Warlock", "XPHB", 2), optionalFeatures: takings }) as CharacterDefinition;
    const cast = (name: string) => ({ ...BLAST, name, origin: WARLOCK });
    const AGONIZING = { source: "Agonizing Blast", bonus: 4, dice: null, offer: null };

    it("adds the Charisma modifier to the chosen cantrip alone", () => {
      const held = featureSpellModifiers(warlock(taking("Toll the Dead")), modifier);
      expect(spellBonuses(held, cast("Toll the Dead"), "damage", 0)).toEqual([AGONIZING]);
      expect(spellBonuses(held, cast("Eldritch Blast"), "damage", 0)).toEqual([]);
    });

    it("adds nothing to any spell until a cantrip is chosen", () => {
      expect(featureSpellModifiers(warlock(taking()), modifier)).toEqual([]);
    });

    it("adds the modifier once to each cantrip a taking chose", () => {
      const held = featureSpellModifiers(
        warlock(taking("Eldritch Blast"), taking("Toll the Dead")),
        modifier,
      );
      expect(spellBonuses(held, cast("Eldritch Blast"), "damage", 0)).toEqual([AGONIZING]);
      expect(spellBonuses(held, cast("Toll the Dead"), "damage", 0)).toEqual([AGONIZING]);
      expect(spellBonuses(held, cast("Chill Touch"), "damage", 0)).toEqual([]);
    });

    it("offers a choice of Warlock cantrips, as Agonizing Blast (PHB) does not", () => {
      expect(optionSpellChoice({ name: "Agonizing Blast", source: "XPHB" })).toEqual({
        cantrip: true,
        class: "Warlock",
      });
      expect(optionSpellChoice({ name: "Agonizing Blast", source: "PHB" })).toBeUndefined();
    });
  });

  it("adds Potent Spellcasting to a cleric cantrip's damage and to no other spell", () => {
    const domain = { name: "Light Domain", source: "PHB" };
    const light = levelsOf("Cleric", "PHB", 8, domain);
    const held = featureSpellModifiers(light, modifier);
    const cleric = { name: "Cleric", source: "PHB" };
    expect(spellBonuses(held, { ...SACRED_FLAME, origin: cleric }, "damage", 0)).toEqual([
      { source: "Potent Spellcasting", bonus: 3, dice: null, offer: null },
    ]);
    expect(spellBonuses(held, { ...SACRED_FLAME, level: 1, origin: cleric }, "damage", 1)).toEqual(
      [],
    );
    expect(
      spellBonuses(
        held,
        { ...SACRED_FLAME, origin: { name: "Wizard", source: "PHB" } },
        "damage",
        0,
      ),
    ).toEqual([]);
    expect(featureSpellModifiers(levelsOf("Cleric", "PHB", 7, domain), modifier)).toEqual([]);
  });

  it("adds 2 plus the slot level to a healing spell of 1st level or higher", () => {
    const life = levelsOf("Cleric", "PHB", 1, { name: "Life Domain", source: "PHB" });
    const held = featureSpellModifiers(life, modifier);
    const cure = { name: "Cure Wounds", level: 1, school: "V", healingDice: "1d8" };
    expect(spellBonuses(held, cure, "healing", 1)[0]?.bonus).toBe(3);
    expect(spellBonuses(held, cure, "healing", 3)[0]?.bonus).toBe(5);
    expect(spellBonuses(held, { ...cure, level: 0 }, "healing", 0)).toEqual([]);
    expect(spellBonuses(held, { ...cure, healingDice: undefined }, "healing", 1)).toEqual([]);
    expect(spellBonuses(held, cure, "damage", 1)).toEqual([]);
  });

  it("applies Empowered Evocation to a wizard's evocation spells alone, offered", () => {
    const wizard = levelsOf("Wizard", "PHB", 10, { name: "School of Evocation", source: "PHB" });
    const held = featureSpellModifiers(wizard, modifier);
    const origin = { name: "Wizard", source: "PHB" };
    const fireball = { name: "Fireball", level: 3, school: "V", damageDice: "8d6", origin };
    expect(spellBonuses(held, fireball, "damage", 3)).toEqual([
      expect.objectContaining({
        source: "Empowered Evocation",
        bonus: 1,
        offer: expect.any(String),
      }),
    ]);
    expect(spellBonuses(held, { ...fireball, school: "I" }, "damage", 3)).toEqual([]);
  });
});

describe("spellRoll", () => {
  it("adds each flat bonus as a term naming its source and each die to the notation", () => {
    const taken = [
      { source: "Agonizing Blast", bonus: 4, dice: null, offer: null },
      { source: "Arcane Firearm", bonus: 0, dice: "1d8", offer: "x" },
    ];
    expect(spellRoll("1d10", taken)).toEqual({
      notation: "1d10+1d8+4",
      terms: [{ source: "Agonizing Blast", value: 4 }],
    });
    expect(spellRoll("1d10", [])).toEqual({ notation: "1d10", terms: [] });
    expect(spellRoll("1d8", [], [{ source: "Spellcasting ability", value: -1 }]).notation).toBe(
      "1d8-1",
    );
  });

  it("puts a flat base after the dice a bonus adds, since notation starts with a pool", () => {
    const bond = { source: "Enhanced Bond", bonus: 0, dice: "1d8", offer: "x" };
    expect(spellRoll("70", [bond]).notation).toBe("1d8+70");
    expect(spellRoll("70+10", [{ ...bond, dice: null, bonus: 9 }]).notation).toBe("70+10+9");
  });
});

describe("spellHealingDice", () => {
  const cure = { level: 1, healingDice: "1d8", healingUpcast: "1d8" };

  it("adds the upcast step once per slot level above the spell's", () => {
    expect(spellHealingDice(cure, 1)).toBe("1d8");
    expect(spellHealingDice(cure, 3)).toBe("3d8");
    expect(spellHealingDice({ level: 1 }, 3)).toBeUndefined();
  });
});
