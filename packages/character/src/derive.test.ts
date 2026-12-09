import type { HitDie } from "@dnd/rules";
import { describe, expect, it } from "vitest";
import {
  ABILITIES,
  type AmmunitionTrait,
  type ArmorBurdenTrait,
  type ArmorTrait,
  type CasterTable,
  type CharacterDefinition,
  type CharacterDerived,
  type CharacterState,
  type ContainerTrait,
  carriedWeight,
  characterDefinitionSchema,
  characterDerivedSchema,
  defaultCharacterState,
  deriveCharacter,
  derivedValue,
  type EntryRef,
  entryKey,
  type FeatGrantTrait,
  hitPointMaximum,
  hitPointsWithin,
  type ItemAbilityTrait,
  type ItemAdvantageTrait,
  type ItemBonusTrait,
  type ItemDefenseTrait,
  type ItemSenseTrait,
  type ItemSkillTrait,
  itemKey,
  overrideKey,
  passiveSkill,
  refKey,
  type SenseGrant,
  type TemporaryModifier,
  type WeaponTrait,
} from "./index.ts";
import type { Ability } from "./refs.ts";
import { raceSummary, totalLevel } from "./summaries.ts";
import {
  DECEPTION,
  definition,
  derivedInput,
  hitDice,
  PERCEPTION,
  ROGUE,
  STEALTH,
  WARLOCK,
  withSkills,
} from "./test/vex.ts";

const noEffects = {
  abilityCheck: 0,
  proficiencyBonus: 0,
  grantsProficiency: false,
  grantsLanguage: false,
};

/** Vex is level 5, so the proficiency bonus is +3; Dexterity 16 and Charisma 17 give +3, Wisdom 12 gives +1. */
describe("passive scores", () => {
  it("doubles the bonus for expertise and adds it once for proficiency", () => {
    expect(passiveSkill(definition, STEALTH, "dex")).toBe(19);
    expect(passiveSkill(definition, DECEPTION, "cha")).toBe(16);
  });

  it("scores a skill the character is not proficient in rather than refusing it", () => {
    expect(passiveSkill(definition, PERCEPTION, "wis")).toBe(11);
  });

  it("rounds half proficiency down, as a bard's Jack of All Trades does", () => {
    const bard = withSkills([{ ref: STEALTH, level: "half" }]);

    expect(passiveSkill(characterDefinitionSchema.parse(bard), STEALTH, "dex")).toBe(14);
  });

  it("matches on the source too, so the other ruleset's row is a different skill", () => {
    expect(passiveSkill(definition, { name: "Stealth", source: "PHB" }, "dex")).toBe(13);
  });

  it("reads a character back out of the database column it was stored in", () => {
    const stored = characterDefinitionSchema.parse(JSON.parse(JSON.stringify(definition)));

    expect(passiveSkill(stored, STEALTH, "dex")).toBe(19);
  });
});

describe("hit point maximum", () => {
  it("takes the first die's highest face, then the roll or the average", () => {
    expect(hitPointMaximum(definition, hitDice).total).toBe(8 + 6 + 5 + 3 + 5 + 2 * 5);
  });

  it("labels an in-range gain the player typed as typed, and one without the mark as rolled", () => {
    const labels = (typed: true | undefined) =>
      hitPointMaximum(
        {
          ...definition,
          levels: definition.levels.map((level, index) =>
            index === 1 && typed ? { ...level, typed } : level,
          ),
        },
        hitDice,
      ).terms.map((term) => term.label);

    expect(labels(true)[1]).toContain("d8 typed 6");
    expect(labels(undefined)[1]).toContain("d8 rolled 6");
  });

  it("reads a character back out of the database column it was stored in", () => {
    const stored = characterDefinitionSchema.parse(JSON.parse(JSON.stringify(definition)));
    expect(hitPointMaximum(stored, hitDice).total).toBe(8 + 6 + 5 + 3 + 5 + 2 * 5);
  });

  it("moves when a multiclass character reorders the levels it took", () => {
    const fighter = { name: "Fighter", source: "XPHB" };
    const wizard = { name: "Wizard", source: "XPHB" };
    const dice = new Map<string, HitDie>([
      [entryKey(fighter), 10],
      [entryKey(wizard), 6],
    ]);
    const fighterFirst = { ...definition, levels: [{ class: fighter }, { class: wizard }] };
    const wizardFirst = { ...definition, levels: [{ class: wizard }, { class: fighter }] };

    expect(hitPointMaximum(fighterFirst, dice).total).toBe(10 + 4 + 2 * 2);
    expect(hitPointMaximum(wizardFirst, dice).total).toBe(6 + 6 + 2 * 2);
  });

  it("rejects a class whose die the catalog did not supply", () => {
    expect(() => hitPointMaximum(definition, new Map([[entryKey(ROGUE), 8]]))).toThrow(
      "No hit die for catalog|Warlock|XPHB",
    );
  });

  it("takes the die for a homebrew class, keyed by its id rather than a name and source", () => {
    const homebrewLevels = { ...definition, levels: [{ class: { homebrewId: "hb_warden" } }] };
    const dice = new Map<string, HitDie>([[entryKey({ homebrewId: "hb_warden" }), 10]]);

    expect(hitPointMaximum(homebrewLevels, dice).total).toBe(10 + 2);
  });

  it("has somewhere to live, overridable like any derived field", () => {
    const computed = hitPointMaximum(definition, hitDice).total;
    const derived = characterDerivedSchema.parse(derivedInput({ hitPointMaximum: { computed } }));
    expect(derivedValue(derived.hitPointMaximum)).toBe(37);
    expect(derivedValue({ ...derived.hitPointMaximum, manual: 45 })).toBe(45);
  });
});

describe("deriveCharacter", () => {
  const STUDDED_LEATHER = { name: "Studded Leather Armor", source: "XPHB" };
  const SHIELD = { name: "Shield", source: "XPHB" };
  const LONGSWORD = { name: "Longsword", source: "XPHB" };
  const PLUS_ONE = { name: "+1 Weapon", source: "DMG" };
  const noBonus = { attack: 0, damage: 0 };
  const noDefenses = {
    resist: [],
    resistChoice: [],
    immune: [],
    conditionImmune: [],
    vulnerable: [],
  };
  const noFeatGrants = {
    savingThrows: [],
    skills: [],
    expertise: [],
    tools: [],
    languages: [],
    armor: [],
    weapons: [],
    resist: [],
    immune: [],
    conditionImmune: [],
    senses: [] as SenseGrant[],
    offers: [],
  };
  const DAGGER_TRAIT: WeaponTrait = {
    kind: "melee",
    properties: ["F|XPHB", "L|XPHB", "T|XPHB"],
    damage: "1d4",
    name: "Dagger",
    category: "simple",
    damageType: "piercing",
    bonus: noBonus,
  };
  const LONGSWORD_TRAIT: WeaponTrait = {
    kind: "melee",
    properties: ["V|XPHB"],
    damage: "1d8",
    versatileDamage: "1d10",
    name: "Longsword",
    category: "martial",
    damageType: "slashing",
    bonus: noBonus,
  };

  /** The Warlock/Rogue fixture, with armor and a shield equipped and proficiency in both. */
  const equipped: CharacterDefinition = {
    ...definition,
    proficiencies: { ...definition.proficiencies, armor: ["Light", "Shields"] },
    inventory: [
      ...definition.inventory,
      { ref: STUDDED_LEATHER, quantity: 1, carried: true, equipped: true, attuned: false },
      { ref: SHIELD, quantity: 1, carried: true, equipped: true, attuned: false },
    ],
  };

  const catalog = {
    hitDice,
    spellcastingAbilities: new Map([[entryKey(WARLOCK), "cha" as const]]),
    casterTables: new Map([
      [
        entryKey(WARLOCK),
        {
          progression: "pact" as const,
          slots: [{ level: 2, total: 2 }],
          preparation: { printed: 4 },
        },
      ],
    ]),
    skills: [
      { ref: DECEPTION, ability: "cha" as const },
      { ref: STEALTH, ability: "dex" as const },
      { ref: PERCEPTION, ability: "wis" as const },
    ],
    sizes: ["medium" as const],
    speed: { walk: 30 },
    armor: new Map([
      [
        entryKey(STUDDED_LEATHER),
        { name: STUDDED_LEATHER.name, category: "light" as const, armorClass: 12 },
      ],
      [entryKey(SHIELD), { name: SHIELD.name, category: "shield" as const, armorClass: 2 }],
    ]),
    weights: new Map<string, number | null>([
      [entryKey({ name: "Dagger", source: "XPHB" }), 1],
      [entryKey({ homebrewId: "hb_01" }), null],
      [entryKey(STUDDED_LEATHER), 13],
      [entryKey(SHIELD), 6],
      [entryKey(LONGSWORD), 3],
    ]),
    weapons: new Map<string, WeaponTrait>([
      [entryKey({ name: "Dagger", source: "XPHB" }), DAGGER_TRAIT],
      [entryKey(LONGSWORD), LONGSWORD_TRAIT],
    ]),
    raceDefenses: noDefenses,
    raceSenses: [] as SenseGrant[],
    itemSenses: new Map<string, ItemSenseTrait>(),
    itemSkills: new Map<string, ItemSkillTrait>(),
    itemDefenses: new Map<string, ItemDefenseTrait>(),
    itemAbilities: new Map<string, ItemAbilityTrait>(),
    itemBonuses: new Map<string, ItemBonusTrait>(),
    itemAdvantages: new Map<string, ItemAdvantageTrait>(),
    armorBurdens: new Map<string, ArmorBurdenTrait>(),
    ammunition: new Map<string, AmmunitionTrait>(),
    containers: new Map<string, ContainerTrait>(),
    featGrants: new Map(),
    homebrewFeatures: new Map(),
    homebrewGranted: [],
    homebrewEffects: new Map(),
    weaponMasteryKinds: new Map<string, number>(),
    classResources: new Map(),
  };

  const derived = deriveCharacter(equipped, catalog);

  it("parses as a derived block", () => {
    expect(characterDerivedSchema.safeParse(derived).success).toBe(true);
  });

  it("raises the maximum by a Hill Dwarf's level count and names the trait", () => {
    const dwarf = {
      ...equipped,
      race: { name: "Dwarf", source: "PHB" },
      subrace: { name: "Hill", source: "PHB" },
    };
    const field = deriveCharacter(dwarf, catalog).hitPointMaximum;
    expect(field.computed).toBe(derived.hitPointMaximum.computed + totalLevel(dwarf));
    expect(field.terms).toContainEqual({
      label: "Dwarven Toughness",
      value: totalLevel(dwarf),
      reference: { name: "Dwarven Toughness", source: "PHB" },
    });
  });

  describe("a homebrew effect on a catalog feature", () => {
    const dwarf = {
      ...equipped,
      race: { name: "Dwarf", source: "PHB" },
      subrace: { name: "Hill", source: "PHB" },
    };
    const toughness = { name: "Dwarven Toughness", source: "PHB" };
    const ruled = {
      ...catalog,
      homebrewEffects: new Map([
        [
          refKey(toughness),
          [{ kind: "bonus" as const, target: "hitPointsPerLevel" as const, value: 2 }],
        ],
      ]),
    };

    it("replaces the recorded mechanics and names the feature", () => {
      const field = deriveCharacter(dwarf, ruled);
      expect(field.hitPointMaximum.computed).toBe(
        derived.hitPointMaximum.computed + 2 * totalLevel(dwarf),
      );
      expect(field.homebrewEffects).toEqual([toughness]);
    });

    it("gives way to the recorded mechanics once removed", () => {
      const field = deriveCharacter(dwarf, catalog);
      expect(field.hitPointMaximum.computed).toBe(
        derived.hitPointMaximum.computed + totalLevel(dwarf),
      );
      expect(field.homebrewEffects).toEqual([]);
    });

    it("applies to a held catalog feat that records no mechanics", () => {
      const actor = { name: "Actor", source: "PHB" };
      const field = deriveCharacter(
        { ...equipped, feats: [...equipped.feats, { ref: actor }] },
        {
          ...catalog,
          homebrewEffects: new Map([
            [refKey(actor), [{ kind: "bonus" as const, target: "initiative" as const, value: 2 }]],
          ]),
        },
      );
      expect(field.initiative.terms).toContainEqual({ label: "Actor", value: 2, reference: actor });
      expect(field.homebrewEffects).toEqual([actor]);
    });

    it("adds a Dexterity check bonus to initiative, a Dexterity check", () => {
      const actor = { name: "Actor", source: "PHB" };
      const check = (abilities: ("dex" | "cha")[]) =>
        deriveCharacter(
          { ...equipped, feats: [...equipped.feats, { ref: actor }] },
          {
            ...catalog,
            homebrewEffects: new Map([
              [
                refKey(actor),
                [{ kind: "roll" as const, roll: "check" as const, abilities, bonus: 2 }],
              ],
            ]),
          },
        ).initiative.terms;
      expect(check(["dex"])).toContainEqual({ label: "Actor", value: 2, reference: actor });
      expect(check(["cha"])).not.toContainEqual(expect.objectContaining({ label: "Actor" }));
    });
  });

  it("raises the maximum by a Draconic Sorcerer's level count when the subclass sits on a later level row", () => {
    const sorcerer = {
      ...equipped,
      levels: [
        { class: { name: "Sorcerer", source: "PHB" } },
        { class: { name: "Sorcerer", source: "PHB" } },
        {
          class: { name: "Sorcerer", source: "PHB" },
          subclass: { name: "Draconic Bloodline", source: "PHB" },
        },
      ],
    };
    const field = deriveCharacter(sorcerer, {
      ...catalog,
      hitDice: new Map([["catalog|Sorcerer|PHB", 6 as const]]),
    }).hitPointMaximum;
    expect(field.terms).toContainEqual({
      label: "Draconic Resilience",
      value: 3,
      reference: expect.objectContaining({ name: "Draconic Resilience", source: "PHB" }),
    });
  });

  it("assembles hit points, size and speed the way the existing fields already do", () => {
    expect(derived.hitPointMaximum.computed).toBe(hitPointMaximum(equipped, hitDice).total);
    expect(derived.size.computed).toBe("medium");
    expect(derived.speed.computed).toEqual({ walk: 30 });
  });

  describe("a reduction to the hit point maximum", () => {
    const reduced = (amount: number) => ({
      activeEffects: [],
      hitPointMaximumReduction: { amount, clearsOnLongRest: true },
      temporaryModifiers: [],
    });
    const term = (value: number) => ({ label: "Maximum reduction", value });

    it("lowers the maximum by its amount, named in the breakdown", () => {
      const field = deriveCharacter(equipped, catalog, reduced(5)).hitPointMaximum;
      expect(field.computed).toBe(derived.hitPointMaximum.computed - 5);
      expect(field.terms.at(-1)).toEqual(term(-5));
    });

    it("leaves a maximum of at least 1", () => {
      const field = deriveCharacter(equipped, catalog, reduced(500)).hitPointMaximum;
      expect(field.computed).toBe(1);
      expect(field.terms.at(-1)).toEqual(term(1 - derived.hitPointMaximum.computed));
    });

    it("lowers an override of the maximum too, leaving at least 1", () => {
      const overridden = (typed: number) => ({
        ...equipped,
        overrides: { hitPointMaximum: typed },
      });
      const field = deriveCharacter(overridden(40), catalog, reduced(5)).hitPointMaximum;
      expect(field.manual).toBe(35);
      expect(field.terms.at(-1)).toEqual(term(-5));
      expect(deriveCharacter(overridden(3), catalog, reduced(5)).hitPointMaximum.manual).toBe(1);
      expect(deriveCharacter(overridden(40), catalog).hitPointMaximum.manual).toBe(40);
    });

    it("halves the maximum the sheet shows for a restore of half of it", () => {
      const warlock = { name: "Warlock", source: "PHB" };
      const celestial: CharacterDefinition = {
        ...equipped,
        edition: "classic",
        levels: Array.from({ length: 14 }, (_, index) => ({
          class: warlock,
          ...(index === 0 && { subclass: { name: "The Celestial", source: "XGE" } }),
        })),
        overrides: { hitPointMaximum: 61 },
      };
      const withWarlock = {
        ...catalog,
        hitDice: new Map<string, HitDie>([...hitDice, [entryKey(warlock), 8]]),
      };
      const restore = deriveCharacter(celestial, withWarlock, reduced(10)).featureRestores.find(
        ({ feature }) => feature.name === "Searing Vengeance",
      );
      expect(restore).toMatchObject({ kind: "heal", dice: null, bonus: 25 });
    });

    it("holds across a level-up, which changes the definition alone", () => {
      const leveled = { ...equipped, levels: [...equipped.levels, { class: WARLOCK }] };
      const unreduced = deriveCharacter(leveled, catalog).hitPointMaximum.computed;
      expect(unreduced).toBeGreaterThan(derived.hitPointMaximum.computed);
      expect(deriveCharacter(leveled, catalog, reduced(5)).hitPointMaximum.computed).toBe(
        unreduced - 5,
      );
    });
  });

  describe("classic exhaustion's halving of the hit point maximum", () => {
    const calm = { activeEffects: [], hitPointMaximumReduction: null, temporaryModifiers: [] };
    const tired = (edition: "classic" | "one", exhaustion: number) =>
      deriveCharacter({ ...equipped, edition }, catalog, { ...calm, exhaustion }).hitPointMaximum;
    const whole = tired("classic", 0).computed;

    it("halves the maximum at level 4, naming exhaustion and its level", () => {
      const field = tired("classic", 4);
      expect(field.computed).toBe(Math.floor(whole / 2));
      expect(field.terms.at(-1)).toEqual({
        label: "Exhaustion 4: maximum halved",
        value: Math.floor(whole / 2) - whole,
      });
    });

    it("leaves the maximum whole below level 4, in 2024 and where no level is held", () => {
      expect(tired("classic", 3)).toEqual(tired("classic", 0));
      expect(tired("one", 5).computed).toBe(tired("one", 0).computed);
      expect(
        deriveCharacter({ ...equipped, edition: "classic" }, catalog, calm).hitPointMaximum
          .computed,
      ).toBe(whole);
    });
  });

  describe("the Restrained condition's speed", () => {
    const calm = { activeEffects: [], hitPointMaximumReduction: null, temporaryModifiers: [] };
    const held = (...names: string[]) =>
      deriveCharacter(equipped, catalog, {
        ...calm,
        conditions: names.map((name) => ({ name, source: "XPHB" })),
      }).speed;

    it("sets every speed to 0 and names the condition", () => {
      const field = held("Restrained");
      expect(field.computed).toEqual({ walk: 0 });
      expect(field.terms.at(-1)).toEqual({ label: "Restrained: walk 30 to 0", value: -30 });
    });

    it("leaves the speed alone under any other condition, or once it is removed", () => {
      expect(held("Poisoned").computed).toEqual({ walk: 30 });
      expect(held().terms).toEqual(deriveCharacter(equipped, catalog).speed.terms);
    });
  });

  describe("exhaustionAs2024 on a classic character", () => {
    const calm = { activeEffects: [], hitPointMaximumReduction: null, temporaryModifiers: [] };
    const tired = (houseRules: object) =>
      deriveCharacter({ ...equipped, edition: "classic", houseRules }, catalog, {
        ...calm,
        exhaustion: 4,
      });
    const printed = tired({});
    const house = tired({ exhaustionAs2024: true });

    it("takes the penalty as a named term on checks, saves and attacks, and no halving", () => {
      const term = { label: "Exhaustion 4: -8", value: -8 };
      expect(printed.initiative.terms).not.toContainEqual(term);
      expect(house.initiative.terms).toContainEqual(term);
      expect(house.savingThrows.str.terms).toContainEqual(term);
      expect(house.skills[0]?.modifier.terms).toContainEqual(term);
      expect(printed.hitPointMaximum.terms.at(-1)?.label).toBe("Exhaustion 4: maximum halved");
      expect(house.hitPointMaximum.terms.map(({ label }) => label)).not.toContain(
        "Exhaustion 4: maximum halved",
      );
    });
  });

  describe("2024 exhaustion's penalty to d20 Tests", () => {
    const calm = { activeEffects: [], hitPointMaximumReduction: null, temporaryModifiers: [] };
    const tired = (edition: "classic" | "one", exhaustion: number) =>
      deriveCharacter({ ...equipped, edition }, catalog, { ...calm, exhaustion });
    const base = tired("one", 0);
    const term = { label: "Exhaustion 2: -4", value: -4 };

    it("takes 2 per level off checks, saves, initiative and attack rolls, naming the level", () => {
      const block = tired("one", 2);
      expect(block.initiative.computed).toBe(base.initiative.computed - 4);
      expect(block.initiative.terms).toContainEqual(term);
      for (const [index, skill] of block.skills.entries()) {
        expect(skill.modifier.computed).toBe((base.skills[index]?.modifier.computed ?? 0) - 4);
        expect(skill.modifier.terms).toContainEqual(term);
        expect(skill.passive.computed).toBe(base.skills[index]?.passive.computed);
      }
      for (const ability of ABILITIES) {
        expect(block.savingThrows[ability].computed).toBe(base.savingThrows[ability].computed - 4);
        expect(block.savingThrows[ability].terms).toContainEqual(term);
      }
      expect(base.attacks.length).toBeGreaterThan(0);
      for (const [index, attack] of block.attacks.entries()) {
        expect(attack.attackBonus.computed).toBe(
          (base.attacks[index]?.attackBonus.computed ?? 0) - 4,
        );
        expect(attack.attackBonus.terms).toContainEqual(term);
      }
      expect(base.spellcasting.length).toBeGreaterThan(0);
      for (const [index, caster] of block.spellcasting.entries()) {
        expect(caster.attackBonus.computed).toBe(
          (base.spellcasting[index]?.attackBonus.computed ?? 0) - 4,
        );
        expect(caster.saveDc.computed).toBe(base.spellcasting[index]?.saveDc.computed);
      }
      expect(block.unarmedStrike.attackBonus.computed).toBe(
        base.unarmedStrike.attackBonus.computed - 4,
      );
    });

    it("adds the penalty to each ability check and leaves the modifier unpenalised", () => {
      const block = tired("one", 2);
      for (const ability of ABILITIES) {
        expect(block.abilityModifiers[ability]).toEqual(base.abilityModifiers[ability]);
        expect(base.abilityChecks[ability].computed).toBe(base.abilityModifiers[ability].computed);
        expect(block.abilityChecks[ability].computed).toBe(
          base.abilityModifiers[ability].computed - 4,
        );
        expect(block.abilityChecks[ability].terms).toContainEqual(term);
      }
    });

    it("builds the check from an overridden modifier", () => {
      const block = deriveCharacter(
        { ...equipped, edition: "one", overrides: { "abilityModifiers.dex": 7 } },
        catalog,
        { ...calm, exhaustion: 2 },
      );
      expect(block.abilityModifiers.dex.manual).toBe(7);
      expect(block.abilityChecks.dex.computed).toBe(3);
      expect(block.abilityChecks.dex.terms).toEqual([
        { label: "Ability modifier", value: 7 },
        term,
      ]);
    });

    it("takes nothing at level 0 or from a classic character", () => {
      expect(tired("one", 0).initiative.terms).not.toContainEqual(
        expect.objectContaining({ label: expect.stringContaining("Exhaustion") }),
      );
      expect(tired("classic", 2).initiative).toEqual(tired("classic", 0).initiative);
      expect(tired("classic", 2).savingThrows).toEqual(tired("classic", 0).savingThrows);
      expect(tired("classic", 2).abilityChecks).toEqual(tired("classic", 0).abilityChecks);
    });
  });

  describe("temporary modifiers", () => {
    const held = (...modifiers: CharacterState["temporaryModifiers"]) => ({
      activeEffects: [],
      hitPointMaximumReduction: null,
      temporaryModifiers: modifiers,
    });
    const curse = (target: TemporaryModifier["target"], amount = -1): TemporaryModifier => ({
      name: "Curse",
      target,
      amount,
      endsOn: null,
    });
    const named = (value: number) => ({ label: "Curse", value });
    const derivedWith = (...modifiers: CharacterState["temporaryModifiers"]) =>
      deriveCharacter(equipped, catalog, held(...modifiers));

    it("adds to armor class as its own term", () => {
      const field = derivedWith(curse({ kind: "armorClass" })).armorClass;
      expect(field.computed).toBe(derived.armorClass.computed - 1);
      expect(field.terms.at(-1)).toEqual(named(-1));
    });

    it("adds to the one saving throw it names", () => {
      const block = derivedWith(curse({ kind: "save", ability: "dex" }, 2));
      expect(block.savingThrows.dex.computed).toBe(derived.savingThrows.dex.computed + 2);
      expect(block.savingThrows.dex.terms.at(-1)).toEqual(named(2));
      expect(block.savingThrows.str.computed).toBe(derived.savingThrows.str.computed);
    });

    it("adds to every skill and initiative as a check, and to the one skill it names alone", () => {
      const checks = derivedWith(curse({ kind: "check" }, 2));
      expect(checks.initiative.computed).toBe(derived.initiative.computed + 2);
      for (const [index, skill] of checks.skills.entries()) {
        expect(skill.modifier.computed).toBe((derived.skills[index]?.modifier.computed ?? 0) + 2);
        expect(skill.passive.computed).toBe((derived.skills[index]?.passive.computed ?? 0) + 2);
      }
      const one = derivedWith(curse({ kind: "skill", ref: STEALTH }, -2));
      const changed = one.skills.filter(
        (skill, index) => skill.modifier.computed !== derived.skills[index]?.modifier.computed,
      );
      expect(changed.map((skill) => skill.ref)).toEqual([STEALTH]);
      expect(changed[0]?.modifier.terms.at(-1)).toEqual(named(-2));
      expect(one.initiative.computed).toBe(derived.initiative.computed);
    });

    it("adds to every attack roll, weapon and spell", () => {
      const block = derivedWith(curse({ kind: "attackRolls" }, 1));
      expect(derived.attacks.length).toBeGreaterThan(0);
      expect(derived.spellcasting.length).toBeGreaterThan(0);
      for (const [index, attack] of block.attacks.entries()) {
        expect(attack.attackBonus.computed).toBe(
          (derived.attacks[index]?.attackBonus.computed ?? 0) + 1,
        );
        expect(attack.attackBonus.terms.at(-1)).toEqual(named(1));
      }
      for (const [index, caster] of block.spellcasting.entries()) {
        expect(caster.attackBonus.computed).toBe(
          (derived.spellcasting[index]?.attackBonus.computed ?? 0) + 1,
        );
      }
    });

    it("adds to the unarmed strike's attack roll", () => {
      const strike = derivedWith(curse({ kind: "attackRolls" }, 1)).unarmedStrike.attackBonus;
      expect(strike.computed).toBe(derived.unarmedStrike.attackBonus.computed + 1);
      expect(strike.terms.at(-1)).toEqual(named(1));
    });

    it("adds to each speed the character has, never below 0", () => {
      expect(derivedWith(curse({ kind: "speed" }, 10)).speed.computed).toEqual({ walk: 40 });
      const slowed = derivedWith(curse({ kind: "speed" }, -50)).speed;
      expect(slowed.computed).toEqual({ walk: 0 });
      expect(slowed.terms.at(-1)).toEqual({ label: "Curse: walk 30 to 0", value: -30 });
    });

    it("adds to the hit point maximum, leaving at least 1, before a reduction", () => {
      const raised = derivedWith(curse({ kind: "hitPointMaximum" }, 5)).hitPointMaximum;
      expect(raised.computed).toBe(derived.hitPointMaximum.computed + 5);
      expect(raised.terms.at(-1)).toEqual({
        ...named(5),
        reference: { derivedField: "temporaryModifier" },
      });
      const floored = derivedWith(curse({ kind: "hitPointMaximum" }, -500)).hitPointMaximum;
      expect(floored.computed).toBe(1);
      const both = deriveCharacter(equipped, catalog, {
        ...held(curse({ kind: "hitPointMaximum" }, 5)),
        hitPointMaximumReduction: { amount: 2, clearsOnLongRest: true },
      }).hitPointMaximum;
      expect(both.computed).toBe(derived.hitPointMaximum.computed + 3);
    });

    it("lowers current hit points above the maximum a change of modifiers leaves", () => {
      const max = derived.hitPointMaximum.computed;
      const within = (current: number | null, ...modifiers: TemporaryModifier[]) =>
        hitPointsWithin(equipped, derivedWith(curse({ kind: "hitPointMaximum" }, 5)), {
          ...defaultCharacterState(),
          hitPoints: { current, temporary: 0 },
          temporaryModifiers: modifiers,
        }).hitPoints.current;
      expect(within(max + 5)).toBe(max);
      expect(within(max + 5, curse({ kind: "hitPointMaximum" }, 5))).toBe(max + 5);
      expect(within(max + 5, curse({ kind: "hitPointMaximum" }, 2))).toBe(max + 2);
      expect(within(max - 1)).toBe(max - 1);
      expect(within(null)).toBeNull();
    });

    it("sits below a manual override, which still replaces the value", () => {
      const field = deriveCharacter(
        { ...equipped, overrides: { armorClass: 20 } },
        catalog,
        held(curse({ kind: "armorClass" })),
      ).armorClass;
      expect(field.manual).toBe(20);
      expect(field.computed).toBe(derived.armorClass.computed - 1);
    });

    it("holds across a level-up, which changes the definition alone", () => {
      const leveled = { ...equipped, levels: [...equipped.levels, { class: WARLOCK }] };
      const unmodified = deriveCharacter(leveled, catalog).armorClass.computed;
      expect(
        deriveCharacter(leveled, catalog, held(curse({ kind: "armorClass" }))).armorClass.computed,
      ).toBe(unmodified - 1);
    });
  });

  it("takes the size the definition picks where the race offers it, and the largest otherwise", () => {
    const sizes = ["tiny" as const, "medium" as const];
    const sized = (size?: "tiny" | "small") =>
      deriveCharacter({ ...equipped, size }, { ...catalog, sizes });
    expect(sized("tiny").size.computed).toBe("tiny");
    expect(sized("tiny").carryingCapacity.computed).toBe(60);
    expect(sized().size.computed).toBe("medium");
    expect(sized("small").size.computed).toBe("medium");
  });

  it("reads the proficiency bonus off total level", () => {
    expect(derived.proficiencyBonus.computed).toBe(3);
  });

  it("grants a saving throw only where the character is proficient", () => {
    expect(derived.savingThrows.wis).toEqual({
      computed: 4,
      manual: null,
      terms: [
        { label: "Wisdom", value: 1 },
        { label: "Proficiency", value: 3 },
      ],
    });
    expect(derived.savingThrows.cha.computed).toBe(6);
    expect(derived.savingThrows.str).toEqual({
      computed: -1,
      manual: null,
      terms: [{ label: "Strength", value: -1 }],
    });
  });

  it("scores every catalog skill, proficient or not, and attaches the skill it came from", () => {
    const deception = derived.skills.find((skill) => skill.ref.name === "Deception");
    const stealth = derived.skills.find((skill) => skill.ref.name === "Stealth");
    const perception = derived.skills.find((skill) => skill.ref.name === "Perception");

    expect(deception?.ability).toBe("cha");
    expect(stealth?.ability).toBe("dex");
    expect(deception?.modifier).toEqual({
      computed: 6,
      manual: null,
      terms: [
        { label: "Charisma", value: 3, reference: DECEPTION },
        { label: "Proficiency", value: 3 },
      ],
    });
    expect(deception?.passive.computed).toBe(16);

    expect(stealth?.modifier.computed).toBe(9);
    expect(stealth?.passive.computed).toBe(19);

    expect(perception?.modifier).toEqual({
      computed: 1,
      manual: null,
      terms: [{ label: "Wisdom", value: 1, reference: PERCEPTION }],
    });
    expect(perception?.passive.computed).toBe(11);
  });

  it("sums worn armor, Dexterity and a shield, referencing the item each term came from", () => {
    expect(derived.armorClass).toEqual({
      computed: 17,
      manual: null,
      terms: [
        { label: "Armor", value: 12, reference: STUDDED_LEATHER },
        { label: "Dexterity", value: 3 },
        { label: "Shield", value: 2, reference: SHIELD },
      ],
    });
  });

  it("sets an unarmored MPMM lizardfolk's Armor Class to 13 plus Dexterity and a tortle's to 17, each plus a shield", () => {
    const shielded = {
      ...equipped,
      inventory: equipped.inventory.filter(
        (item) => !("name" in item.ref) || item.ref.name !== STUDDED_LEATHER.name,
      ),
    };
    const acOf = (race: string, dex: number, def = shielded) =>
      deriveCharacter(
        {
          ...def,
          race: { name: race, source: "MPMM" },
          abilityScores: { ...def.abilityScores, dex },
        },
        catalog,
      ).armorClass.computed;
    expect(acOf("Lizardfolk", 16)).toBe(13 + 3 + 2);
    expect(acOf("Tortle", 16)).toBe(17 + 2);
    expect(acOf("Tortle", 8)).toBe(17 + 2);
    expect(acOf("Lizardfolk", 8)).toBe(13 - 1 + 2);
  });

  it("sets an unarmored GGR loxodon's Armor Class to 12 plus Constitution and a TTP tortle's to 17, each plus a shield", () => {
    const shielded = {
      ...equipped,
      inventory: equipped.inventory.filter(
        (item) => !("name" in item.ref) || item.ref.name !== STUDDED_LEATHER.name,
      ),
    };
    const acOf = (race: string, source: string, dex: number, con: number) =>
      deriveCharacter(
        {
          ...shielded,
          race: { name: race, source },
          abilityScores: { ...shielded.abilityScores, dex, con },
        },
        catalog,
      ).armorClass.computed;
    expect(acOf("Loxodon", "GGR", 16, 16)).toBe(12 + 3 + 2);
    expect(acOf("Loxodon", "GGR", 8, 16)).toBe(12 + 3 + 2);
    expect(acOf("Tortle", "TTP", 16, 10)).toBe(17 + 2);
    expect(acOf("Tortle", "TTP", 8, 10)).toBe(17 + 2);
  });

  it("lets a tortle's fixed base and a Barbarian's Dexterity-adding base compete, the higher winning", () => {
    const BARBARIAN = { name: "Barbarian", source: "XPHB" };
    const withBarbarian = {
      ...catalog,
      hitDice: new Map([...hitDice, [entryKey(BARBARIAN), 12 as const]]),
    };
    const acOf = (dex: number, con: number) =>
      deriveCharacter(
        {
          ...definition,
          inventory: [],
          race: { name: "Tortle", source: "MPMM" },
          levels: [{ class: BARBARIAN }],
          abilityScores: { ...definition.abilityScores, dex, con },
        },
        withBarbarian,
      ).armorClass;
    expect(acOf(8, 10).computed).toBe(17);
    expect(acOf(8, 10).terms).toContainEqual(
      expect.objectContaining({ label: "Dexterity", value: 0 }),
    );
    expect(acOf(16, 20).computed).toBe(10 + 3 + 5);
    expect(acOf(16, 20).terms).toContainEqual(
      expect.objectContaining({ label: "Dexterity", value: 3 }),
    );
  });

  it("falls back to the unarmored base rather than throwing when nothing resolves", () => {
    const unarmored = deriveCharacter(definition, { ...catalog, armor: new Map() });
    expect(unarmored.armorClass.computed).toBe(13);
  });

  describe("armor class from feats and options", () => {
    const DAGGER = { name: "Dagger", source: "XPHB" };
    const hold = (ref: EntryRef, equippedItem = true) => ({
      ref,
      quantity: 1,
      carried: true,
      equipped: equippedItem,
      attuned: false,
    });
    const classic = (
      extra: Partial<CharacterDefinition>,
      ...items: ReturnType<typeof hold>[]
    ): CharacterDefinition => ({ ...definition, inventory: items, ...extra });
    const feat = (name: string, source = "PHB") => ({ feats: [{ ref: { name, source } }] });
    const ac = (def: CharacterDefinition) => deriveCharacter(def, catalog).armorClass;

    it("adds Defense only while armor is worn, and names it", () => {
      const defense = {
        optionalFeatures: [
          { featureType: "FS:F", ref: { name: "Defense", source: "PHB" } },
        ] as CharacterDefinition["optionalFeatures"],
      };
      expect(ac(classic(defense, hold(STUDDED_LEATHER)))).toMatchObject({
        computed: 16,
        terms: expect.arrayContaining([
          { label: "Defense", value: 1, reference: { name: "Defense", source: "PHB" } },
        ]),
      });
      expect(ac(classic(defense)).computed).toBe(13);
    });

    it("adds the 2024 Defense feat only while armor is worn", () => {
      const defense = feat("Defense", "XPHB");
      expect(ac(classic(defense, hold(STUDDED_LEATHER)))).toMatchObject({
        computed: 16,
        terms: expect.arrayContaining([
          { label: "Defense", value: 1, reference: { name: "Defense", source: "XPHB" } },
        ]),
      });
      expect(ac(classic(defense)).computed).toBe(13);
    });

    it("adds Dual Wielder only with a melee weapon in each hand", () => {
      const dual = feat("Dual Wielder");
      expect(ac(classic(dual, hold(DAGGER), hold(LONGSWORD))).computed).toBe(14);
      expect(ac(classic(dual, hold(DAGGER), hold(LONGSWORD, false))).computed).toBe(13);
    });

    it("counts a stack's weapons and never a two-handed weapon toward Dual Wielder", () => {
      const dual = feat("Dual Wielder");
      const GREATSWORD = { name: "Greatsword", source: "XPHB" };
      const two = {
        ...catalog,
        weights: new Map([...catalog.weights, [entryKey(GREATSWORD), 6]]),
        weapons: new Map([
          ...catalog.weapons,
          [
            entryKey(GREATSWORD),
            {
              ...LONGSWORD_TRAIT,
              name: "Greatsword",
              versatileDamage: undefined,
              properties: ["H|XPHB", "2H|XPHB"],
            },
          ],
        ]),
      };
      const acOf = (def: CharacterDefinition) => deriveCharacter(def, two).armorClass.computed;
      expect(acOf(classic(dual, { ...hold(DAGGER), quantity: 2 }))).toBe(14);
      expect(acOf(classic(dual, { ...hold(DAGGER), quantity: 1 }))).toBe(13);
      expect(acOf(classic(dual, hold(DAGGER), hold(GREATSWORD)))).toBe(13);
      const gripped = Object.assign(hold(LONGSWORD), { grip: "two-handed" as const });
      expect(acOf(classic(dual, hold(DAGGER), gripped))).toBe(13);
    });

    it.each(["PHB", "XPHB"])(
      "lets the %s Medium Armor Master admit 3 Dexterity at a score of 16",
      (source) => {
        const HIDE = { name: "Hide Armor", source: "XPHB" };
        const medium = {
          ...catalog,
          weights: new Map([...catalog.weights, [entryKey(HIDE), 12]]),
          armor: new Map([
            [entryKey(HIDE), { name: HIDE.name, category: "medium" as const, armorClass: 12 }],
          ]),
        };
        const withFeat = classic(feat("Medium Armor Master", source), hold(HIDE));
        const plain = classic({}, hold(HIDE));
        expect(deriveCharacter(plain, medium).armorClass.computed).toBe(14);
        expect(deriveCharacter(withFeat, medium).armorClass.computed).toBe(15);
        const weak = {
          abilityScores: { ...definition.abilityScores, dex: 15 },
        };
        expect(deriveCharacter({ ...withFeat, ...weak }, medium).armorClass.computed).toBe(14);
        const light = (def: CharacterDefinition) => ac(def).computed;
        expect(light(classic(feat("Medium Armor Master", source), hold(STUDDED_LEATHER)))).toBe(
          light(classic({}, hold(STUDDED_LEATHER))),
        );
      },
    );

    it("gives Dragon Hide an unarmored 13 that a shield keeps and armor ends", () => {
      const dragon = feat("Dragon Hide", "XGE");
      const bare = deriveCharacter(classic(dragon), { ...catalog, armor: new Map() });
      expect(bare.armorClass.terms).toContainEqual(
        expect.objectContaining({ label: "Dragon Hide", value: 3 }),
      );
      expect(ac(classic(dragon, hold(STUDDED_LEATHER))).computed).toBe(15);
      expect(ac(classic(dragon, hold(STUDDED_LEATHER))).terms).not.toContainEqual(
        expect.objectContaining({ label: "Dragon Hide" }),
      );
      const shielded = deriveCharacter(classic(dragon, hold(SHIELD)), {
        ...catalog,
        armor: new Map([
          [entryKey(SHIELD), { name: SHIELD.name, category: "shield" as const, armorClass: 2 }],
        ]),
      });
      expect(shielded.armorClass.terms).toContainEqual(
        expect.objectContaining({ label: "Dragon Hide", value: 3 }),
      );
      expect(shielded.armorClass.terms).toContainEqual(
        expect.objectContaining({ reference: SHIELD }),
      );
    });

    it("adds Soul of the Forge from Cleric level 6 in heavy armor, keyed by the full subclass name", () => {
      const CLERIC = { name: "Cleric", source: "PHB" };
      const PLATE = { name: "Plate Armor", source: "XPHB" };
      const forge = (levels: number) =>
        classic(
          {
            levels: Array.from({ length: levels }, (_, index) => ({
              class: CLERIC,
              ...(index === 0 ? { subclass: { name: "Forge Domain", source: "XGE" } } : {}),
            })),
          },
          hold(PLATE),
        );
      const withPlate = {
        ...catalog,
        weights: new Map([...catalog.weights, [entryKey(PLATE), 65]]),
        hitDice: new Map([...hitDice, [entryKey(CLERIC), 8 as const]]),
        armor: new Map([
          [entryKey(PLATE), { name: PLATE.name, category: "heavy" as const, armorClass: 18 }],
        ]),
      };
      expect(deriveCharacter(forge(5), withPlate).armorClass.computed).toBe(18);
      expect(deriveCharacter(forge(6), withPlate).armorClass).toMatchObject({
        computed: 19,
        terms: expect.arrayContaining([expect.objectContaining({ label: "Soul of the Forge" })]),
      });
    });
  });

  describe("features that grant proficiency or half of it", () => {
    const PERFORMANCE = { name: "Performance", source: "XPHB" };
    const ATHLETICS = { name: "Athletics", source: "XPHB" };
    const featureCatalog = (...classes: string[]) => ({
      ...catalog,
      skills: [
        ...catalog.skills,
        { ref: PERFORMANCE, ability: "cha" as const },
        { ref: ATHLETICS, ability: "str" as const },
      ],
      hitDice: new Map([
        ...hitDice,
        ...classes.map((name) => [entryKey({ name, source: "PHB" }), 8 as const] as const),
      ]),
    });
    const as = (
      className: string,
      level: number,
      subclass?: string,
      extra: Partial<CharacterDefinition> = {},
      subclassSource = "PHB",
    ): CharacterDefinition => ({
      ...definition,
      levels: Array.from({ length: level }, (_, index) => ({
        class: { name: className, source: "PHB" },
        ...(index === 0 && subclass
          ? { subclass: { name: subclass, source: subclassSource } }
          : {}),
      })),
      ...extra,
    });
    const skill = (block: CharacterDerived, name: string) =>
      block.skills.find((row) => row.ref.name === name);

    it("adds heavy armor for a Life domain cleric and takes it back when the subclass goes", () => {
      const cleric = featureCatalog("Cleric");
      const life = deriveCharacter(as("Cleric", 1, "Life Domain"), cleric);
      expect(life.featGrants.computed.armor).toEqual([
        { name: "heavy", from: ["Bonus Proficiency"] },
      ]);
      const plain = deriveCharacter(as("Cleric", 1), cleric);
      expect(plain.featGrants.computed.armor).toEqual([]);
    });

    it("grants a subclass feature's proficiency only from the level it arrives at", () => {
      const rogue = featureCatalog("Rogue");
      const tools = (level: number) =>
        deriveCharacter(as("Rogue", level, "Assassin"), rogue).featGrants.computed.tools;
      expect(tools(2)).toEqual([]);
      expect(tools(3)).toEqual([
        { name: "disguise kit", from: ["Bonus Proficiencies"] },
        { name: "poisoner's kit", from: ["Bonus Proficiencies"] },
      ]);
    });

    it("grants a skill, and keeps a hand-set level that is higher", () => {
      const monk = featureCatalog("Monk");
      const granted = deriveCharacter(as("Monk", 3, "Way of the Drunken Master", {}, "XGE"), monk);
      expect(skill(granted, "Performance")?.modifier.computed).toBe(3 + 2);
      const set = (level: "expertise" | "proficient") =>
        deriveCharacter(
          as(
            "Monk",
            3,
            "Way of the Drunken Master",
            {
              proficiencies: { ...definition.proficiencies, skills: [{ ref: PERFORMANCE, level }] },
            },
            "XGE",
          ),
          monk,
        );
      expect(skill(set("expertise"), "Performance")?.modifier.computed).toBe(3 + 2 * 2);
      expect(skill(set("proficient"), "Performance")?.modifier.computed).toBe(3 + 2);
    });

    it("keeps an armor proficiency the player set once, not twice", () => {
      const cleric = featureCatalog("Cleric");
      const block = deriveCharacter(
        as("Cleric", 1, "Life Domain", {
          proficiencies: { ...definition.proficiencies, armor: ["heavy"] },
        }),
        cleric,
      );
      expect(block.unproficientItems).toEqual([]);
      expect(block.featGrants.computed.armor).toEqual([
        { name: "heavy", from: ["Bonus Proficiency"] },
      ]);
    });

    describe("picks a feature offers", () => {
      const pick = (
        className: string,
        level: number,
        feature: { name: string; source: string; level: number; subclass?: string },
        picks: NonNullable<CharacterDefinition["featureChoices"][number]["picks"]>,
        subclass?: string,
        subclassSource = "PHB",
      ) =>
        as(
          className,
          level,
          subclass,
          {
            featureChoices: [
              {
                feature: {
                  name: feature.name,
                  source: feature.source,
                  className,
                  classSource: "PHB",
                  level: feature.level,
                  ...(feature.subclass && {
                    subclass: { shortName: feature.subclass, source: subclassSource },
                  }),
                },
                options: [],
                picks,
              },
            ],
          },
          subclassSource,
        );
      const skills = (picked: CharacterDerived) =>
        Object.fromEntries(picked.featGrants.computed.skills.map((row) => [row.ref.name, row]));

      it("doubles the proficiency of a skill a rogue's Expertise names, from its level on", () => {
        const rogue = featureCatalog("Rogue");
        const expertise = { name: "Expertise", source: "PHB", level: 1 };
        const plain = deriveCharacter(as("Rogue", 1), rogue);
        const named = deriveCharacter(
          pick("Rogue", 1, expertise, { expertise: ["deception"] }),
          rogue,
        );
        expect(skill(named, "Deception")?.modifier.computed).toBe(
          (skill(plain, "Deception")?.modifier.computed ?? 0) + 2,
        );
        expect(skills(named).Deception).toMatchObject({ level: "expertise", from: ["Expertise"] });
        const early = deriveCharacter(
          pick("Rogue", 5, { ...expertise, level: 6 }, { expertise: ["deception"] }),
          rogue,
        );
        expect(skills(early).Deception).toBeUndefined();
      });

      it("grants expertise only in a skill the character is proficient in", () => {
        const rogue = featureCatalog("Rogue");
        const expertise = { name: "Expertise", source: "PHB", level: 1 };
        const lacking = deriveCharacter(
          pick("Rogue", 1, expertise, { expertise: ["athletics"] }),
          rogue,
        );
        expect(skills(lacking).Athletics).toBeUndefined();
      });

      it("grants a Lore bard three skills as proficiencies and ignores a fourth", () => {
        const bard = featureCatalog("Bard");
        const lore = { name: "Bonus Proficiencies", source: "PHB", level: 3, subclass: "Lore" };
        const block = deriveCharacter(
          pick(
            "Bard",
            3,
            lore,
            { skills: ["athletics", "performance", "perception", "stealth"] },
            "College of Lore",
          ),
          bard,
        );
        expect(Object.keys(skills(block)).sort()).toEqual([
          "Athletics",
          "Perception",
          "Performance",
        ]);
        expect(skills(block).Athletics).toMatchObject({
          level: "proficient",
          from: ["Bonus Proficiencies"],
        });
      });

      it("grants the Knowledge domain two languages and expertise in each skill it picks", () => {
        const ARCANA = { name: "Arcana", source: "XPHB" };
        const cleric = featureCatalog("Cleric");
        const withArcana = {
          ...cleric,
          skills: [...cleric.skills, { ref: ARCANA, ability: "int" as const }],
        };
        const blessings = {
          name: "Blessings of Knowledge",
          source: "PHB",
          level: 1,
          subclass: "Knowledge",
        };
        const picks = { languages: ["elvish", "dwarvish"], skills: ["arcana", "athletics"] };
        const block = deriveCharacter(
          pick("Cleric", 1, blessings, picks, "Knowledge Domain"),
          withArcana,
        );
        expect(block.featGrants.computed.languages.map(({ name }) => name)).toEqual([
          "elvish",
          "dwarvish",
        ]);
        expect(skills(block).Arcana).toMatchObject({ level: "expertise" });
        expect(skills(block).Athletics).toBeUndefined();
      });

      it("grants a Cavalier a language in place of a listed skill, and no skill off the list", () => {
        const fighter = featureCatalog("Fighter");
        const bonus = { name: "Bonus Proficiency", source: "XGE", level: 3, subclass: "Cavalier" };
        const cavalier = (picks: { skills?: string[]; languages?: string[] }) =>
          deriveCharacter(pick("Fighter", 3, bonus, picks, "Cavalier", "XGE"), fighter);
        const language = cavalier({ languages: ["elvish"] });
        expect(language.featGrants.computed.languages).toEqual([
          { name: "elvish", from: ["Bonus Proficiency"] },
        ]);
        expect(skills(language)).toEqual({});
        expect(Object.keys(skills(cavalier({ skills: ["performance"] })))).toEqual(["Performance"]);
        expect(skills(cavalier({ skills: ["athletics"] }))).toEqual({});
        const both = cavalier({ skills: ["performance"], languages: ["elvish"] });
        expect(Object.keys(skills(both))).toEqual(["Performance"]);
        expect(both.featGrants.computed.languages).toEqual([]);
      });

      it("doubles a rogue's proficiency with thieves' tools that Expertise names, where the rogue holds it", () => {
        const rogue = featureCatalog("Rogue");
        const expertise = { name: "Expertise", source: "PHB", level: 1 };
        const holding = (tools: CharacterDefinition["proficiencies"]["tools"]) => ({
          ...pick("Rogue", 1, expertise, { expertise: ["thieves' tools", "deception"] }),
          proficiencies: { ...definition.proficiencies, tools },
        });
        const held = deriveCharacter(
          holding([{ name: "Thieves' Tools", level: "proficient" }]),
          rogue,
        );
        expect(held.featGrants.computed.toolExpertise).toEqual([
          { name: "thieves' tools", from: ["Expertise"] },
        ]);
        expect(skills(held).Deception).toMatchObject({ level: "expertise" });
        expect(deriveCharacter(holding([]), rogue).featGrants.computed.toolExpertise).toEqual([]);
      });

      it("applies Deft Explorer's and Primal Knowledge's picks only under the optional class features rule", () => {
        const optional = { houseRules: { optionalClassFeatures: true } };
        const ranger = featureCatalog("Ranger");
        const deft = { name: "Deft Explorer", source: "TCE", level: 1 };
        const canny = pick("Ranger", 1, deft, { languages: ["elvish", "dwarvish"] });
        expect(deriveCharacter(canny, ranger).featGrants.computed.languages).toEqual([]);
        expect(
          deriveCharacter({ ...canny, ...optional }, ranger).featGrants.computed.languages.map(
            ({ name }) => name,
          ),
        ).toEqual(["elvish", "dwarvish"]);
        const barbarian = featureCatalog("Barbarian");
        const primal = { name: "Primal Knowledge", source: "TCE", level: 3 };
        const knowing = (level: number, extra: Partial<CharacterDefinition> = {}) => ({
          ...pick("Barbarian", level, primal, { skills: ["athletics", "perception"] }),
          ...extra,
        });
        expect(skills(deriveCharacter(knowing(3), barbarian))).toEqual({});
        expect(Object.keys(skills(deriveCharacter(knowing(3, optional), barbarian)))).toEqual([
          "Athletics",
        ]);
        expect(
          Object.keys(skills(deriveCharacter(knowing(10, optional), barbarian))).sort(),
        ).toEqual(["Athletics", "Perception"]);
      });

      it("takes a pick back when the feature goes, and keeps it stored", () => {
        const base = featureCatalog("Cleric");
        const cleric = {
          ...base,
          skills: [
            ...base.skills,
            { ref: { name: "Persuasion", source: "XPHB" }, ability: "cha" as const },
          ],
        };
        const order = { name: "Bonus Proficiencies", source: "TCE", level: 1, subclass: "Order" };
        const held = pick(
          "Cleric",
          1,
          order,
          { skills: ["persuasion", "athletics"] },
          "Order Domain",
          "TCE",
        );
        expect(Object.keys(skills(deriveCharacter(held, cleric)))).toEqual(["Persuasion"]);
        const without = { ...held, levels: [{ class: { name: "Cleric", source: "PHB" } }] };
        expect(Object.keys(skills(deriveCharacter(without, cleric)))).toEqual([]);
        expect(without.featureChoices[0]?.picks).toEqual({ skills: ["persuasion", "athletics"] });
      });
    });

    it("adds Otherworldly Glamour's Wisdom to every Charisma check, and to no other roll", () => {
      const ranger = featureCatalog("Ranger");
      const glamour = deriveCharacter(as("Ranger", 3, "Fey Wanderer", {}, "TCE"), ranger);
      const plain = deriveCharacter(as("Ranger", 3), ranger);
      const term = expect.objectContaining({ label: "Otherworldly Glamour" });
      const wisdom = Math.max(1, glamour.abilityModifiers.wis.computed);
      expect(glamour.abilityChecks.cha.computed).toBe(plain.abilityChecks.cha.computed + wisdom);
      expect(skill(glamour, "Performance")?.modifier.computed).toBe(
        (skill(plain, "Performance")?.modifier.computed ?? 0) + wisdom,
      );
      expect(skill(glamour, "Performance")?.passive.computed).toBe(
        (skill(plain, "Performance")?.passive.computed ?? 0) + wisdom,
      );
      expect(glamour.abilityChecks.wis.terms).not.toContainEqual(term);
      expect(skill(glamour, "Athletics")?.modifier.terms).not.toContainEqual(term);
      expect(glamour.savingThrows.cha.terms).not.toContainEqual(term);
      expect(glamour.initiative.terms).not.toContainEqual(term);
    });

    it("adds half the proficiency bonus, rounded down, to a check the bard lacks proficiency in", () => {
      const bard = featureCatalog("Bard");
      const jack = deriveCharacter(as("Bard", 5), bard);
      const plain = deriveCharacter(as("Bard", 1), bard);
      expect(skill(jack, "Perception")?.modifier.computed).toBe(
        (skill(plain, "Perception")?.modifier.computed ?? 0) + 1,
      );
      expect(skill(jack, "Perception")?.modifier.terms).toContainEqual(
        expect.objectContaining({ label: "Jack of All Trades", value: 1 }),
      );
      expect(skill(jack, "Perception")?.passive.computed).toBe(
        (skill(plain, "Perception")?.passive.computed ?? 0) + 1,
      );
      expect(jack.abilityChecks.cha.terms).toContainEqual(
        expect.objectContaining({ label: "Jack of All Trades", value: 1 }),
      );
      expect(jack.initiative.terms).toContainEqual(
        expect.objectContaining({ label: "Jack of All Trades", value: 1 }),
      );
    });

    it("adds nothing to a skill the character is proficient in", () => {
      const bard = featureCatalog("Bard");
      const trained = deriveCharacter(
        as("Bard", 5, undefined, {
          proficiencies: {
            ...definition.proficiencies,
            skills: [{ ref: PERCEPTION, level: "proficient" }],
          },
        }),
        bard,
      );
      expect(skill(trained, "Perception")?.modifier.terms).not.toContainEqual(
        expect.objectContaining({ label: "Jack of All Trades" }),
      );
    });

    it("rounds a Champion's Remarkable Athlete up and limits it to Strength, Dexterity and Constitution", () => {
      const fighter = featureCatalog("Fighter");
      const champion = (level: number) =>
        deriveCharacter(as("Fighter", level, "Champion"), fighter);
      const terms = (block: CharacterDerived, ability: Ability) =>
        block.abilityChecks[ability].terms.filter((term) => term.label === "Remarkable Athlete");
      expect(terms(champion(7), "str")).toEqual([expect.objectContaining({ value: 2 })]);
      expect(terms(champion(7), "wis")).toEqual([]);
      expect(terms(champion(6), "str")).toEqual([]);
    });

    it("does not stack two half proficiencies on one check", () => {
      const bard = featureCatalog("Bard", "Fighter");
      const both = deriveCharacter(
        {
          ...definition,
          levels: [...as("Bard", 2).levels, ...as("Fighter", 11, "Champion").levels],
        },
        bard,
      );
      const half = both.abilityChecks.str.terms.filter(
        (term) => term.label === "Jack of All Trades" || term.label === "Remarkable Athlete",
      );
      expect(half).toEqual([expect.objectContaining({ label: "Remarkable Athlete", value: 3 })]);
    });
  });

  it("adds a Monk's Wisdom to the unarmored base, and a manual armor class still wins", () => {
    const MONK = { name: "Monk", source: "XPHB" };
    const monk: CharacterDefinition = {
      ...definition,
      levels: [{ class: MONK }],
      inventory: [],
    };
    const withMonk = {
      ...catalog,
      hitDice: new Map([...hitDice, [entryKey(MONK), 8 as const]]),
    };
    const result = deriveCharacter(monk, withMonk);
    expect(result.armorClass).toEqual({
      computed: 14,
      manual: null,
      terms: [
        { label: "Armor", value: 10 },
        { label: "Dexterity", value: 3 },
        {
          label: "Unarmored Defense (Wisdom)",
          value: 1,
          reference: { name: "Unarmored Defense", source: "XPHB" },
        },
      ],
    });
    const overridden = deriveCharacter({ ...monk, overrides: { armorClass: 20 } }, withMonk);
    expect(overridden.armorClass.manual).toBe(20);
  });

  describe("a multiclass character", () => {
    const BARBARIAN = { name: "Barbarian", source: "XPHB" };
    const MONK = { name: "Monk", source: "XPHB" };
    const FIGHTER = { name: "Fighter", source: "XPHB" };
    const withClasses = {
      ...catalog,
      hitDice: new Map([
        ...hitDice,
        [entryKey(BARBARIAN), 12 as const],
        [entryKey(MONK), 8 as const],
        [entryKey(FIGHTER), 10 as const],
      ]),
    };
    const levelled = (...groups: [typeof FIGHTER, number][]): CharacterDefinition => ({
      ...definition,
      inventory: [],
      levels: groups.flatMap(([owner, count]) =>
        Array.from({ length: count }, () => ({ class: owner })),
      ),
    });

    it("takes the higher of a Barbarian's and a Monk's unarmored base, once, and names it", () => {
      const bases = (con: number, wis: number) =>
        deriveCharacter(
          {
            ...levelled([BARBARIAN, 1], [MONK, 1]),
            abilityScores: { ...definition.abilityScores, con, wis },
          },
          withClasses,
        ).armorClass.terms.filter((term) => term.label.startsWith("Unarmored Defense"));
      expect(bases(12, 16)).toMatchObject([{ label: "Unarmored Defense (Wisdom)", value: 3 }]);
      expect(bases(18, 10)).toMatchObject([
        { label: "Unarmored Defense (Constitution)", value: 4 },
      ]);
    });

    it("takes the better Extra Attack of two classes, never their sum", () => {
      const attacks = (...groups: [typeof FIGHTER, number][]) =>
        deriveCharacter(levelled(...groups), withClasses).turn.attacks;
      expect(attacks([FIGHTER, 5], [MONK, 5])).toBe(2);
      expect(attacks([FIGHTER, 11], [MONK, 5])).toBe(3);
    });
  });

  it("omits the reference when the equipped armor is homebrew", () => {
    const homebrewArmor = { homebrewId: "hb_leather" };
    const withHomebrew: CharacterDefinition = {
      ...definition,
      inventory: [
        ...definition.inventory,
        { ref: homebrewArmor, quantity: 1, carried: true, equipped: true, attuned: false },
      ],
    };
    const homebrewCatalog = {
      ...catalog,
      armor: new Map([
        [
          entryKey(homebrewArmor),
          { name: "Homebrew armor", category: "light" as const, armorClass: 11 },
        ],
      ]),
      weights: new Map([...catalog.weights, [entryKey(homebrewArmor), 10]]),
    };

    const result = deriveCharacter(withHomebrew, homebrewCatalog);

    expect(result.armorClass.terms).toContainEqual({ label: "Armor", value: 11 });
  });

  it("sets every ability's modifier off its score", () => {
    expect(derived.abilityModifiers.str).toEqual({
      computed: -1,
      manual: null,
      terms: [{ label: "Score 8", value: -1 }],
    });
    expect(derived.abilityModifiers.cha.computed).toBe(3);
  });

  it("reads every score through its increases, so a racial +2 moves the modifier and the save", () => {
    const raised = deriveCharacter(
      {
        ...equipped,
        abilityIncreases: [
          { ability: "str", amount: 2, grantedBy: "race" },
          { ability: "str", amount: 1, grantedBy: "background" },
        ],
      },
      catalog,
    );
    expect(raised.abilityModifiers.str.terms).toEqual([{ label: "Score 11", value: 0 }]);
    expect(raised.savingThrows.str.computed).toBe(0);
  });

  it("pools hit dice by die size, so two d8 classes share one pool", () => {
    expect(derived.hitDice).toEqual([{ die: 8, total: { computed: 5, manual: null, terms: [] } }]);
  });

  it("keeps a pool per die size, in the order each was first taken", () => {
    const fighter = { name: "Fighter", source: "XPHB" };
    const multiclass = deriveCharacter(
      { ...equipped, levels: [...equipped.levels, { class: fighter }] },
      { ...catalog, hitDice: new Map([...hitDice, [entryKey(fighter), 10 as const]]) },
    );
    expect(multiclass.hitDice.map((pool) => [pool.die, pool.total.computed])).toEqual([
      [8, 5],
      [10, 1],
    ]);
  });

  it("rejects a class with no hit die rather than guessing one", () => {
    expect(() => deriveCharacter(equipped, { ...catalog, hitDice: new Map() })).toThrow(RangeError);
  });

  it("weighs the load, coins included, against what Strength 8 carries", () => {
    expect(derived.carryingCapacity).toEqual({ computed: 120, manual: null, terms: [] });
    expect(derived.carriedWeight).toBe(carriedWeight(equipped, catalog.weights, new Map()));
    expect(derived.carriedWeight).toBe(2 + 13 + 6 + 1);
  });

  it("names the encumbrance tier where the table plays the variant, and none where it does not", () => {
    expect(derived.encumbrance).toBe("unencumbered");
    const laden = deriveCharacter(equipped, {
      ...catalog,
      weights: new Map([...catalog.weights, [entryKey(SHIELD), 90]]),
    });
    expect(laden.encumbrance).toBe("heavilyEncumbered");
    expect(deriveCharacter({ ...equipped, houseRules: {} }, catalog).encumbrance).toBeNull();
  });

  describe("heavy encumbrance's disadvantage", () => {
    const carrying = (pounds: number) => ({
      ...catalog,
      weights: new Map([...catalog.weights, [entryKey(SHIELD), pounds]]),
    });
    const fromLoad = (definition: CharacterDefinition, pounds: number) =>
      deriveCharacter(definition, carrying(pounds)).rollEffects.computed.filter(
        (effect) => effect.source === "Heavily encumbered",
      );

    it("marks every Strength, Dexterity and Constitution check, save and attack", () => {
      const marked = fromLoad(equipped, 90);
      expect(marked).toHaveLength(9);
      expect(marked.every((effect) => effect.mode === "disadvantage")).toBe(true);
      expect(new Set(marked.map(({ roll, target }) => `${roll} ${target}`))).toEqual(
        new Set(
          ["check", "save", "attack"].flatMap((roll) =>
            ["str", "dex", "con"].map((ability) => `${roll} ${ability}`),
          ),
        ),
      );
    });

    it("marks nothing while merely encumbered, or where the table plays without the variant", () => {
      expect(fromLoad(equipped, 30)).toEqual([]);
      expect(fromLoad({ ...equipped, houseRules: {} }, 90)).toEqual([]);
    });
  });

  it("gives three attunement slots, and more to a high-level Artificer", () => {
    expect(derived.attunementSlots).toEqual({ computed: 3, manual: null, terms: [] });
    const artificer = { name: "Artificer", source: "TCE" };
    const tinkerer = deriveCharacter(
      { ...equipped, levels: Array.from({ length: 14 }, () => ({ class: artificer })) },
      { ...catalog, hitDice: new Map([[entryKey(artificer), 8 as const]]) },
    );
    expect(tinkerer.attunementSlots.computed).toBe(5);
  });

  describe("gear the character lacks proficiency with", () => {
    const HIDE = { name: "Hide Armor", source: "XPHB" };
    const gear = (equippedHide: boolean): CharacterDefinition => ({
      ...equipped,
      inventory: [
        ...equipped.inventory,
        { ref: LONGSWORD, quantity: 1, carried: false, equipped: false, attuned: false },
        { ref: HIDE, quantity: 1, carried: true, equipped: equippedHide, attuned: false },
      ],
    });
    const withHide = {
      ...catalog,
      weights: new Map([...catalog.weights, [entryKey(HIDE), 12]]),
      armor: new Map<string, ArmorTrait>([
        ...catalog.armor,
        [entryKey(HIDE), { name: HIDE.name, category: "medium" as const, armorClass: 12 }],
      ]),
    };

    it("names the proficiency each entry needs, equipped, carried or neither", () => {
      expect(deriveCharacter(gear(false), withHide).unproficientItems).toEqual([
        { entry: 4, requires: "Martial weapons" },
        { entry: 5, requires: "Medium armor" },
      ]);
      const shieldless = { ...equipped, proficiencies: definition.proficiencies };
      expect(deriveCharacter(shieldless, catalog).unproficientItems).toEqual([
        { entry: 3, requires: "Shields" },
      ]);
    });

    it("puts Strength and Dexterity rolls at disadvantage and stops casting while the armor is worn", () => {
      const worn = deriveCharacter(gear(true), withHide);
      const fromHide = worn.rollEffects.computed.filter((effect) => effect.source === HIDE.name);
      expect(
        new Set(fromHide.map(({ mode, roll, target }) => `${mode} ${roll} ${target}`)),
      ).toEqual(
        new Set(
          ["check", "save", "attack"].flatMap((roll) =>
            ["str", "dex"].map((ability) => `disadvantage ${roll} ${ability}`),
          ),
        ),
      );
      expect(fromHide).toHaveLength(6);
      expect(worn.castingBlockedBy).toEqual([HIDE.name]);

      const stowed = deriveCharacter(gear(false), withHide);
      expect(stowed.rollEffects.computed.some((effect) => effect.source === HIDE.name)).toBe(false);
      expect(stowed.castingBlockedBy).toEqual([]);
    });

    it("reports heavy armor worn only while it is equipped", () => {
      const PLATE = { name: "Plate Armor", source: "XPHB" };
      const heavy = (equippedPlate: boolean): CharacterDefinition => ({
        ...equipped,
        inventory: [
          { ref: PLATE, quantity: 1, carried: true, equipped: equippedPlate, attuned: false },
        ],
      });
      const withPlate = {
        ...catalog,
        weights: new Map([...catalog.weights, [entryKey(PLATE), 65]]),
        armor: new Map<string, ArmorTrait>([
          [entryKey(PLATE), { name: PLATE.name, category: "heavy" as const, armorClass: 18 }],
        ]),
      };
      expect(deriveCharacter(heavy(true), withPlate).heavyArmorWorn).toBe(true);
      expect(deriveCharacter(heavy(false), withPlate).heavyArmorWorn).toBe(false);
      expect(deriveCharacter(gear(true), withHide).heavyArmorWorn).toBe(false);
    });

    it("counts an armor the character is proficient with by name", () => {
      const ELVEN_CHAIN = { name: "Elven Chain", source: "DMG" };
      const worn = (armor: string[]): CharacterDefinition => ({
        ...equipped,
        proficiencies: { ...equipped.proficiencies, armor },
        inventory: [
          ...equipped.inventory,
          { ref: ELVEN_CHAIN, quantity: 1, carried: true, equipped: true, attuned: false },
        ],
      });
      const chain = {
        ...catalog,
        weights: new Map([...catalog.weights, [entryKey(ELVEN_CHAIN), 20]]),
        armor: new Map<string, ArmorTrait>([
          ...catalog.armor,
          [entryKey(ELVEN_CHAIN), { name: ELVEN_CHAIN.name, category: "medium", armorClass: 14 }],
        ]),
      };

      expect(deriveCharacter(worn(["Light", "Shields"]), chain).castingBlockedBy).toEqual([
        ELVEN_CHAIN.name,
      ]);
      const named = deriveCharacter(worn(["Light", "Shields", "Elven Chain"]), chain);
      expect(named.castingBlockedBy).toEqual([]);
      expect(named.unproficientItems).toEqual([]);
    });

    it("charges a shield as armor in a 2014 game and not in a 2024 one", () => {
      const untrained = { ...equipped, proficiencies: definition.proficiencies };
      const fromShield = (block: CharacterDerived) =>
        block.rollEffects.computed.filter((effect) => effect.source === "Shield");
      const one = deriveCharacter(untrained, catalog);
      expect(one.castingBlockedBy).toEqual([]);
      expect(fromShield(one)).toEqual([]);
      const classic = deriveCharacter({ ...untrained, edition: "classic" }, catalog);
      expect(classic.castingBlockedBy).toEqual(["Shield"]);
      expect(fromShield(classic)).toHaveLength(6);
    });
  });

  describe("an untrained shield's armor class", () => {
    const untrained = { ...equipped, proficiencies: definition.proficiencies };
    const shieldTerms = (block: CharacterDerived) =>
      block.armorClass.terms.filter((term) => term.label.startsWith("Shield"));

    it("adds no bonus in a 2024 game and says why", () => {
      const trained = deriveCharacter(equipped, catalog).armorClass;
      const block = deriveCharacter(untrained, catalog).armorClass;
      expect(block.computed).toBe(trained.computed - 2);
      expect(shieldTerms(deriveCharacter(untrained, catalog))).toEqual([
        { label: "Shield (not proficient)", value: 0, reference: SHIELD },
      ]);
    });

    it("keeps the bonus in a 2014 game and for a proficient 2024 character", () => {
      const classic = deriveCharacter({ ...untrained, edition: "classic" }, catalog);
      expect(shieldTerms(classic)).toEqual([{ label: "Shield", value: 2, reference: SHIELD }]);
      expect(shieldTerms(deriveCharacter(equipped, catalog))).toEqual([
        { label: "Shield", value: 2, reference: SHIELD },
      ]);
    });
  });

  describe("attacks", () => {
    const longsword = (entry: Partial<CharacterDefinition["inventory"][number]> = {}) => ({
      ref: LONGSWORD,
      quantity: 1,
      carried: true,
      equipped: false,
      attuned: false,
      ...entry,
    });
    const withSword = (
      entry: Partial<CharacterDefinition["inventory"][number]> = {},
      base: CharacterDefinition = definition,
    ): CharacterDefinition => ({ ...base, inventory: [...base.inventory, longsword(entry)] });
    const attackOf = (block: CharacterDerived, entry: number) =>
      block.attacks.find((attack) => attack.entry === entry);

    it("attacks with a finesse dagger's better Dexterity, terms and all", () => {
      expect(attackOf(derived, 0)).toEqual({
        extraDamage: [],
        featureDamage: [],
        entry: 0,
        ability: "dex",
        attackBonus: {
          computed: 6,
          manual: null,
          terms: [
            { label: "Dexterity", value: 3 },
            { label: "Proficiency", value: 3, reference: undefined },
          ],
        },
        critThreshold: { computed: 20, manual: null, terms: [{ label: "Base", value: 20 }] },
        damage: {
          dice: "1d4",
          type: "piercing",
          modifier: { computed: 3, manual: null, terms: [{ label: "Dexterity", value: 3 }] },
        },
        grip: null,
        mastery: [],
        graze: null,
        toppleDc: null,
        cleaveModifier: null,
        range: null,
        ammunition: null,
        reload: null,
        options: [],
      });
    });

    describe("the off-hand attack", () => {
      const dagger = (equippedNow: boolean) => ({
        ref: { name: "Dagger", source: "XPHB" },
        quantity: 1,
        carried: true,
        equipped: equippedNow,
        attuned: false,
      });
      const wielding = (...flags: boolean[]): CharacterDefinition => ({
        ...definition,
        inventory: flags.map(dagger),
      });
      const offHand = (...flags: boolean[]) =>
        deriveCharacter(wielding(...flags), catalog).offHandAttack;

      it("is the second equipped light melee weapon, its damage without the positive modifier", () => {
        const attack = offHand(true, true);
        expect(attack?.entry).toBe(1);
        expect(attack?.attackBonus.computed).toBe(6);
        expect(attack?.damage?.modifier).toEqual({
          computed: 0,
          manual: null,
          terms: [{ label: "Off-hand", value: 0 }],
        });
      });

      it("leaves the main hand's damage whole", () => {
        const [main] = deriveCharacter(wielding(true, true), catalog).attacks;
        expect(main?.damage?.modifier.computed).toBe(3);
      });

      it("is absent with fewer than two light weapons equipped", () => {
        expect(offHand(true, false)).toBeNull();
        expect(offHand(false, false)).toBeNull();
        expect(
          deriveCharacter(withSword({ equipped: true }, wielding(true)), catalog).offHandAttack,
        ).toBeNull();
      });

      it("keeps a manual override beside the computed value", () => {
        const edited = deriveCharacter(
          { ...wielding(true, true), overrides: { "offHandAttack.attackBonus": 9 } },
          catalog,
        );
        expect(edited.offHandAttack?.attackBonus).toMatchObject({ computed: 6, manual: 9 });
      });
    });

    it("gives every character an unarmed strike of Strength plus proficiency, 1 plus Strength damage", () => {
      expect(derived.unarmedStrike).toEqual({
        extraDamage: [],
        featureDamage: [],
        attackBonus: {
          computed: 2,
          manual: null,
          terms: [
            { label: "Strength", value: -1 },
            { label: "Proficiency", value: 3, reference: undefined },
          ],
        },
        critThreshold: { computed: 20, manual: null, terms: [{ label: "Base", value: 20 }] },
        damage: {
          dice: "1d1",
          type: "bludgeoning",
          modifier: { computed: -1, manual: null, terms: [{ label: "Strength", value: -1 }] },
        },
        options: [],
      });
    });

    describe("features that change attacks", () => {
      const fighter = (level: number, extra: Partial<CharacterDefinition> = {}) =>
        deriveCharacter(
          {
            ...definition,
            levels: Array.from({ length: level }, (_, index) => ({
              class: { name: "Fighter", source: "PHB" },
              ...(index === 0 ? { subclass: { name: "Champion", source: "PHB" } } : {}),
            })),
            ...extra,
          },
          {
            ...catalog,
            hitDice: new Map([
              ...hitDice,
              [entryKey({ name: "Fighter", source: "PHB" }), 10 as const],
            ]),
          },
        );

      it("scores a Champion's critical hit on 19 with every weapon and unarmed, named for the feature", () => {
        const champion = fighter(3);
        const terms = [
          { label: "Base", value: 20 },
          { label: "Improved Critical", value: -1 },
        ];
        expect(attackOf(champion, 0)?.critThreshold).toEqual({ computed: 19, manual: null, terms });
        expect(champion.unarmedStrike.critThreshold).toEqual({ computed: 19, manual: null, terms });
        expect(fighter(2).unarmedStrike.critThreshold.computed).toBe(20);
      });

      it("offers a feature's trade on the unarmed strike, and none bound to a weapon", () => {
        const pact = { name: "Improved Pact Weapon", source: "XGE" };
        const feature = (ref: { name: string; source: string }) =>
          fighter(1, {
            optionalFeatures: [{ featureType: "EI", ref }],
          } as Partial<CharacterDefinition>);
        expect(feature(pact).unarmedStrike.options).toEqual([]);
        expect(attackOf(feature(pact), 0)?.options).toEqual([
          expect.objectContaining({ source: "Improved Pact Weapon", attack: 1, damage: 1 }),
        ]);
        expect(feature({ name: "Feinting Attack", source: "PHB" }).unarmedStrike.options).toEqual(
          [],
        );
      });

      it("adds Dueling to a lone one-handed melee weapon's damage, and not beside a second", () => {
        const dueling = { feats: [{ ref: { name: "Dueling", source: "XPHB" } }] };
        const alone = attackOf(fighter(1, dueling), 0)?.damage?.modifier;
        expect(alone?.terms).toContainEqual({
          label: "Dueling",
          value: 2,
          reference: { name: "Dueling", source: "XPHB" },
        });
        const paired = fighter(1, {
          ...dueling,
          inventory: [...definition.inventory, longsword({ equipped: true })],
        });
        expect(attackOf(paired, 0)?.damage?.modifier.terms).not.toContainEqual(
          expect.objectContaining({ label: "Dueling" }),
        );
      });

      it("lists Reckless Attack as a Strength attack effect with its condition", () => {
        const barbarian = deriveCharacter(
          {
            ...definition,
            levels: Array.from({ length: 2 }, () => ({
              class: { name: "Barbarian", source: "XPHB" },
            })),
          },
          {
            ...catalog,
            hitDice: new Map([
              ...hitDice,
              [entryKey({ name: "Barbarian", source: "XPHB" }), 12 as const],
            ]),
          },
        );
        expect(barbarian.rollEffects.computed).toContainEqual(
          expect.objectContaining({ source: "Reckless Attack", roll: "attack", target: "str" }),
        );
      });

      const classed = (
        name: string,
        level: number,
        cells: { key: string; value: string }[],
        extra: Partial<CharacterDefinition> = {},
      ) =>
        deriveCharacter(
          {
            ...definition,
            levels: Array.from({ length: level }, () => ({ class: { name, source: "PHB" } })),
            ...extra,
          },
          {
            ...catalog,
            hitDice: new Map([...hitDice, [entryKey({ name, source: "PHB" }), 8 as const]]),
            classResources: new Map([[entryKey({ name, source: "PHB" }), cells]]),
          },
        );

      it("offers Charger's trade on a Monk's unarmed strike", () => {
        const monk = classed("Monk", 5, [{ key: "martial_arts", value: "1d6" }], {
          feats: [{ ref: { name: "Charger", source: "PHB" } }],
        } as Partial<CharacterDefinition>);
        expect(monk.unarmedStrike.options.map(({ source, damage }) => [source, damage])).toEqual([
          ["Charger", 5],
        ]);
      });

      it("rolls a Monk's unarmed strike and dagger with the Martial Arts die and Dexterity, until armor is worn", () => {
        const monk = classed("Monk", 5, [{ key: "martial_arts", value: "1d6" }]);
        expect(monk.unarmedStrike.damage).toMatchObject({
          dice: "1d6",
          modifier: { computed: 3, terms: [{ label: "Dexterity", value: 3 }] },
        });
        expect(attackOf(monk, 0)?.damage?.dice).toBe("1d6");
        const armored = classed("Monk", 5, [{ key: "martial_arts", value: "1d6" }], {
          inventory: equipped.inventory,
        });
        expect(armored.unarmedStrike.damage).toMatchObject({
          dice: "1d1",
          modifier: { computed: -1 },
        });
        expect(attackOf(armored, 0)?.damage?.dice).toBe("1d4");
      });

      it("drops Martial Arts while a weapon that is not a monk weapon is equipped", () => {
        const monk = classed("Monk", 5, [{ key: "martial_arts", value: "1d6" }], {
          inventory: [...definition.inventory, longsword({ equipped: true })],
        });
        expect(monk.unarmedStrike.damage.dice).toBe("1d1");
      });

      it("keeps Martial Arts with a kensei weapon equipped, and grants proficiency with each from its level", () => {
        const kensei = (level: number, weapons: string[]) =>
          classed("Monk", level, [{ key: "martial_arts", value: "1d6" }], {
            levels: Array.from({ length: level }, (_, index) => ({
              class: { name: "Monk", source: "PHB" },
              ...(index === 0 && { subclass: { name: "Way of the Kensei", source: "XGE" } }),
            })),
            inventory: [...definition.inventory, longsword({ equipped: true })],
            featureChoices: [
              {
                feature: {
                  name: "Path of the Kensei",
                  source: "XGE",
                  className: "Monk",
                  classSource: "PHB",
                  subclass: { shortName: "Kensei", source: "XGE" },
                  level: 3,
                },
                options: [],
                picks: { weapons },
              },
            ],
          });
        const granted = (block: CharacterDerived) =>
          block.featGrants.computed.weapons.map(({ name }) => name);
        expect(kensei(5, ["longsword", "shortbow"]).unarmedStrike.damage.dice).toBe("1d6");
        expect(kensei(5, ["dagger", "shortbow"]).unarmedStrike.damage.dice).toBe("1d1");
        expect(granted(kensei(5, ["longsword", "shortbow", "rapier"]))).toEqual([
          "longsword",
          "shortbow",
        ]);
        expect(granted(kensei(6, ["longsword", "shortbow", "rapier"]))).toEqual([
          "longsword",
          "shortbow",
          "rapier",
        ]);
        expect(granted(kensei(5, ["greatsword", "shortbow"]))).toEqual(["shortbow"]);
      });

      it("drops Martial Arts while a shield alone is equipped", () => {
        const monk = classed("Monk", 5, [{ key: "martial_arts", value: "1d6" }], {
          inventory: [
            ...definition.inventory,
            { ref: SHIELD, quantity: 1, carried: true, equipped: true, attuned: false },
          ],
        });
        expect(monk.unarmedStrike.damage.dice).toBe("1d1");
      });

      it("joins the 2024 Martial Arts die and Dexterous Attacks, and keeps them with a light martial weapon alone", () => {
        const MONK = { name: "Monk", source: "XPHB" };
        const SCIMITAR = { name: "Scimitar", source: "XPHB" };
        const monk = (weapon: { name: string; source: string }) =>
          deriveCharacter(
            {
              ...definition,
              levels: Array.from({ length: 5 }, () => ({ class: MONK })),
              inventory: [
                ...definition.inventory,
                { ref: weapon, quantity: 1, carried: true, equipped: true, attuned: false },
              ],
            },
            {
              ...catalog,
              hitDice: new Map([...hitDice, [entryKey(MONK), 8 as const]]),
              classResources: new Map([[entryKey(MONK), [{ key: "martial_arts", value: "1d8" }]]]),
              weights: new Map([...catalog.weights, [entryKey(SCIMITAR), 3]]),
              weapons: new Map([
                ...catalog.weapons,
                [
                  entryKey(SCIMITAR),
                  {
                    ...LONGSWORD_TRAIT,
                    name: "Scimitar",
                    properties: ["F|XPHB", "L|XPHB"],
                    damage: "1d6",
                    versatileDamage: undefined,
                  },
                ],
              ]),
            },
          );
        const light = monk(SCIMITAR);
        expect(light.unarmedStrike.damage).toMatchObject({
          dice: "1d8",
          modifier: { computed: 3, terms: [{ label: "Dexterity", value: 3 }] },
        });
        expect(attackOf(light, 2)?.damage?.dice).toBe("1d8");
        expect(monk(LONGSWORD).unarmedStrike.damage.dice).toBe("1d1");
      });

      it("offers Sneak Attack at the Rogue table's dice on a finesse weapon, and not unarmed", () => {
        const rogue = classed("Rogue", 5, [{ key: "sneak_attack", value: "3d6" }]);
        expect(attackOf(rogue, 0)?.featureDamage).toEqual([
          {
            source: "Sneak Attack",
            dice: "3d6",
            bonus: 0,
            type: null,
            offer: { condition: expect.any(String), oncePerTurn: true, slot: null },
          },
        ]);
        expect(rogue.unarmedStrike.featureDamage).toEqual([]);
      });

      it("adds Improved Divine Smite to every melee hit and offers Divine Smite for a slot", () => {
        const paladin = classed("Paladin", 11, []);
        expect(attackOf(paladin, 0)?.featureDamage).toEqual([
          {
            source: "Divine Smite",
            dice: "2d8",
            bonus: 0,
            type: "radiant",
            offer: {
              condition: "on a melee weapon hit",
              oncePerTurn: false,
              slot: { max: 5, versus: "an undead or a fiend" },
            },
          },
          { source: "Improved Divine Smite", dice: "1d8", bonus: 0, type: "radiant", offer: null },
        ]);
      });
    });

    it("keeps a manual override of the unarmed strike beside its computed value", () => {
      const edited = deriveCharacter(
        { ...definition, overrides: { "unarmedStrike.attackBonus": 9 } },
        catalog,
      );
      expect(edited.unarmedStrike.attackBonus).toMatchObject({ computed: 2, manual: 9 });
    });

    it("lists only weapons, skipping the armor and the homebrew trinket", () => {
      expect(derived.attacks.map((attack) => attack.entry)).toEqual([0]);
    });

    it("leaves out a weapon the character is not carrying", () => {
      const left = deriveCharacter(withSword({ carried: false }), catalog);
      expect(attackOf(left, 2)).toBeUndefined();
    });

    it("adds proficiency by category or by the weapon's own name, and not otherwise", () => {
      const named = (weapons: string[]) =>
        attackOf(
          deriveCharacter(
            withSword(
              {},
              { ...definition, proficiencies: { ...definition.proficiencies, weapons } },
            ),
            catalog,
          ),
          2,
        )?.attackBonus.computed;
      expect(named(["Simple"])).toBe(-1);
      expect(named(["martial"])).toBe(2);
      expect(named(["longsword"])).toBe(2);
    });

    it("says in the breakdown why a weapon the character lacks proficiency with adds none", () => {
      expect(attackOf(deriveCharacter(withSword(), catalog), 2)?.attackBonus).toEqual({
        computed: -1,
        manual: null,
        terms: [
          { label: "Strength", value: -1 },
          { label: "Not proficient", value: 0 },
        ],
      });
    });

    it("reads a proficiency spelled the way the book prints it", () => {
      const named = (weapons: string[]) =>
        attackOf(
          deriveCharacter(
            withSword(
              {},
              { ...definition, proficiencies: { ...definition.proficiencies, weapons } },
            ),
            catalog,
          ),
          2,
        )?.attackBonus.computed;
      expect(named(["Martial weapons"])).toBe(2);
      expect(named(["Longswords"])).toBe(2);
      expect(named(["Simple weapons"])).toBe(-1);
    });

    it("rolls a versatile weapon's stored grip, one-handed where none is stored", () => {
      const damage = (grip?: "two-handed") =>
        attackOf(deriveCharacter(withSword(grip ? { grip } : {}), catalog), 2);
      expect(damage()?.damage?.dice).toBe("1d8");
      expect(damage()?.grip).toEqual({ held: "one-handed", twoHandedBlocked: false });
      expect(damage("two-handed")?.damage?.dice).toBe("1d10");
    });

    it("holds a versatile weapon one-handed while it and a shield are both equipped", () => {
      const both = deriveCharacter(
        withSword({ equipped: true, grip: "two-handed" }, equipped),
        catalog,
      );
      const sword = attackOf(both, 4);
      expect(sword?.damage?.dice).toBe("1d8");
      expect(sword?.grip).toEqual({ held: "one-handed", twoHandedBlocked: true });

      const stowed = deriveCharacter(withSword({ grip: "two-handed" }, equipped), catalog);
      expect(attackOf(stowed, 4)?.grip).toEqual({ held: "two-handed", twoHandedBlocked: false });
    });

    it("gives Great Weapon Fighting to a versatile weapon in two hands, and not in one or beside a shield", () => {
      const fighting = {
        optionalFeatures: [
          { featureType: "FS:F", ref: { name: "Great Weapon Fighting", source: "XPHB" } },
        ],
      } as Partial<CharacterDefinition>;
      const lowDice = (
        entry: Partial<CharacterDefinition["inventory"][number]>,
        base = definition,
      ) =>
        attackOf(
          deriveCharacter({ ...withSword(entry, base), ...fighting }, catalog),
          base.inventory.length,
        )?.damage?.lowDice;
      expect(lowDice({ grip: "two-handed" })).toEqual({
        source: "Great Weapon Fighting",
        atMost: 2,
        as: 3,
      });
      expect(lowDice({})).toBeUndefined();
      expect(lowDice({ equipped: true, grip: "two-handed" }, equipped)).toBeUndefined();

      const greatsword = {
        ...catalog,
        weapons: new Map([
          ...catalog.weapons,
          [
            entryKey(LONGSWORD),
            { ...LONGSWORD_TRAIT, versatileDamage: undefined, properties: ["2H|XPHB"] },
          ],
        ]),
      };
      const twoHandedProperty = (
        entry: Partial<CharacterDefinition["inventory"][number]>,
        base = definition,
      ) =>
        attackOf(
          deriveCharacter({ ...withSword(entry, base), ...fighting }, greatsword),
          base.inventory.length,
        )?.damage?.lowDice;
      expect(twoHandedProperty({})?.source).toBe("Great Weapon Fighting");
      expect(twoHandedProperty({ equipped: true }, equipped)).toBeUndefined();
    });

    it("gives a melee weapon a Barbarian's Brutal Critical dice, and a Barbarian below 9 none", () => {
      const barbarian = (level: number) =>
        attackOf(
          deriveCharacter(
            {
              ...withSword({}),
              levels: Array.from({ length: level }, () => ({
                class: { name: "Barbarian", source: "PHB" },
              })),
            },
            {
              ...catalog,
              hitDice: new Map([
                ...hitDice,
                [entryKey({ name: "Barbarian", source: "PHB" }), 12 as const],
              ]),
            },
          ),
          2,
        )?.damage?.criticalDice;
      expect(barbarian(13)).toEqual({ source: "Brutal Critical (2 dice)", dice: 2 });
      expect(barbarian(8)).toBeUndefined();
    });

    it("adds a magic weapon's bonus to each roll, referencing the row that granted it", () => {
      const magic = deriveCharacter(withSword({ variant: PLUS_ONE }), {
        ...catalog,
        weights: new Map([...catalog.weights, [itemKey({ ref: LONGSWORD, variant: PLUS_ONE }), 3]]),
        weapons: new Map([
          ...catalog.weapons,
          [
            itemKey({ ref: LONGSWORD, variant: PLUS_ONE }),
            { ...LONGSWORD_TRAIT, bonus: { attack: 1, damage: 1, reference: PLUS_ONE } },
          ],
        ]),
      });
      const sword = attackOf(magic, 2);
      expect(sword?.attackBonus.terms).toContainEqual({
        label: "Magic",
        value: 1,
        reference: PLUS_ONE,
      });
      expect(sword?.attackBonus.computed).toBe(0);
      expect(sword?.damage?.modifier.computed).toBe(0);
    });

    it("parses as the derived block's attacks", () => {
      const block = deriveCharacter(withSword({}, equipped), catalog);
      expect(characterDerivedSchema.parse(block).attacks).toHaveLength(2);
    });
  });

  describe("weapon mastery", () => {
    const TOPPLE = { name: "Topple", source: "XPHB" };
    const FIGHTER = { name: "Fighter", source: "XPHB" };
    const mastered = {
      ...catalog,
      weapons: new Map([
        ...catalog.weapons,
        [entryKey(LONGSWORD), { ...LONGSWORD_TRAIT, mastery: [TOPPLE] }],
        [
          entryKey({ name: "Dagger", source: "XPHB" }),
          { ...DAGGER_TRAIT, mastery: [{ name: "Nick", source: "XPHB" }] },
        ],
      ]),
    };
    const armed = (
      weaponMasteries: CharacterDefinition["weaponMasteries"],
      base: CharacterDefinition = equipped,
    ): CharacterDefinition => ({
      ...base,
      weaponMasteries,
      inventory: [
        ...base.inventory,
        { ref: LONGSWORD, quantity: 1, carried: true, equipped: true, attuned: false },
      ],
    });
    const masteryOf = (block: CharacterDerived, entry: number) =>
      block.attacks.find((attack) => attack.entry === entry)?.mastery;

    it("shows a chosen kind's mastery on its attack, whatever the casing of the name", () => {
      const block = deriveCharacter(armed([{ name: "longsword", source: "XPHB" }]), mastered);

      expect(masteryOf(block, 4)).toEqual([TOPPLE]);
      expect(masteryOf(block, 0)).toEqual([]);
    });

    it("shows none before a kind is chosen, or on a weapon with no mastery to show", () => {
      expect(masteryOf(deriveCharacter(armed([]), mastered), 4)).toEqual([]);
      expect(masteryOf(deriveCharacter(armed([LONGSWORD]), catalog), 4)).toEqual([]);
    });

    const strong = (definition: CharacterDefinition, str: number): CharacterDefinition => ({
      ...definition,
      abilityScores: { ...definition.abilityScores, str },
    });
    const attackAt = (block: CharacterDerived, entry: number) =>
      block.attacks.find((attack) => attack.entry === entry);

    it("sets Topple's save DC from the attack's ability modifier and proficiency", () => {
      const block = deriveCharacter(strong(armed([LONGSWORD]), 16), mastered);

      expect(attackAt(block, 4)?.toppleDc).toEqual({
        computed: 14,
        manual: null,
        terms: [
          { label: "Base", value: 8 },
          { label: "Strength", value: 3 },
          { label: "Proficiency", value: 3 },
        ],
      });
      expect(attackAt(deriveCharacter(armed([]), mastered), 4)?.toppleDc).toBeNull();
    });

    it("leaves a positive ability modifier out of Cleave's damage, and keeps a negative one", () => {
      const cleaving = {
        ...catalog,
        weapons: new Map([
          ...catalog.weapons,
          [
            entryKey(LONGSWORD),
            { ...LONGSWORD_TRAIT, mastery: [{ name: "Cleave", source: "XPHB" }] },
          ],
        ]),
      };
      const block = deriveCharacter(strong(armed([LONGSWORD]), 16), cleaving);

      expect(attackAt(block, 4)?.damage?.modifier.computed).toBe(3);
      expect(attackAt(block, 4)?.cleaveModifier).toEqual({
        computed: 0,
        manual: null,
        terms: [{ label: "Cleave", value: 0 }],
      });
      expect(
        attackAt(deriveCharacter(armed([LONGSWORD]), cleaving), 4)?.cleaveModifier?.computed,
      ).toBe(-1);
      expect(attackAt(block, 4)?.toppleDc).toBeNull();
      expect(attackAt(deriveCharacter(armed([]), cleaving), 4)?.cleaveModifier).toBeNull();
    });

    it("sets Graze's damage from the attack's ability modifier, none where it is not positive", () => {
      const grazing = {
        ...catalog,
        weapons: new Map([
          ...catalog.weapons,
          [
            entryKey(LONGSWORD),
            { ...LONGSWORD_TRAIT, mastery: [{ name: "Graze", source: "XPHB" }] },
          ],
        ]),
      };

      expect(attackAt(deriveCharacter(strong(armed([LONGSWORD]), 16), grazing), 4)?.graze).toBe(3);
      expect(
        attackAt(deriveCharacter(strong(armed([LONGSWORD]), 10), grazing), 4)?.graze,
      ).toBeNull();
      expect(attackAt(deriveCharacter(strong(armed([]), 16), grazing), 4)?.graze).toBeNull();
    });

    it("works out nothing for a property of that name from another source", () => {
      const homebrewTopple = { name: "Topple", source: "Homebrew" };
      const block = deriveCharacter(strong(armed([LONGSWORD]), 16), {
        ...catalog,
        weapons: new Map([
          ...catalog.weapons,
          [entryKey(LONGSWORD), { ...LONGSWORD_TRAIT, mastery: [homebrewTopple] }],
        ]),
      });

      expect(attackAt(block, 4)?.mastery).toEqual([homebrewTopple]);
      expect(attackAt(block, 4)?.toppleDc).toBeNull();
    });

    describe("Nick", () => {
      const DAGGER = { name: "Dagger", source: "XPHB" };
      const SICKLE = { name: "Sickle", source: "XPHB" };
      const nicking = {
        ...mastered,
        weights: new Map([...mastered.weights, [entryKey(SICKLE), 2]]),
        weapons: new Map([
          ...mastered.weapons,
          [
            entryKey(SICKLE),
            { ...DAGGER_TRAIT, name: "Sickle", mastery: [{ name: "Sap", source: "XPHB" }] },
          ],
        ]),
      };
      const nickOf = (
        refs: (typeof DAGGER)[],
        weaponMasteries: CharacterDefinition["weaponMasteries"] = [DAGGER, SICKLE],
      ) =>
        deriveCharacter(
          {
            ...equipped,
            weaponMasteries,
            inventory: refs.map((ref) => ({
              ref,
              quantity: 1,
              carried: true,
              equipped: true,
              attuned: false,
            })),
          },
          nicking,
        ).offHandAttack?.nick;

      it("holds where either light weapon of the pair has it", () => {
        expect(nickOf([SICKLE, DAGGER])).toBe(true);
        expect(nickOf([DAGGER, SICKLE])).toBe(true);
      });

      it("ignores a third equipped weapon with Nick outside the pair", () => {
        expect(nickOf([SICKLE, SICKLE, DAGGER])).toBe(false);
      });

      it("needs the Nick weapon's kind among the chosen masteries", () => {
        expect(nickOf([SICKLE, DAGGER], [SICKLE])).toBe(false);
      });
    });

    it("leaves a 2014 character with no mastery", () => {
      const classic = { ...armed([LONGSWORD]), edition: "classic" as const };
      const block = deriveCharacter(classic, {
        ...mastered,
        weaponMasteryKinds: new Map([[entryKey(FIGHTER), 3]]),
      });

      expect(masteryOf(block, 4)).toEqual([]);
      expect(block.weaponMasteryLimit.computed).toBe(0);
    });

    it("limits the kinds by what each class allows at its level, one term per class", () => {
      const multiclass: CharacterDefinition = {
        ...equipped,
        levels: [{ class: FIGHTER }, { class: ROGUE }, { class: FIGHTER }],
      };
      const block = deriveCharacter(multiclass, {
        ...catalog,
        hitDice: new Map([...hitDice, [entryKey(FIGHTER), 10 as const]]),
        weaponMasteryKinds: new Map([
          [entryKey(FIGHTER), 3],
          [entryKey(ROGUE), 2],
        ]),
      });

      expect(block.weaponMasteryLimit).toEqual({
        computed: 5,
        manual: null,
        terms: [
          { label: "Fighter", value: 3, reference: FIGHTER },
          { label: "Rogue", value: 2, reference: ROGUE },
        ],
      });
    });

    it("limits a character whose classes have no Weapon Mastery to none", () => {
      expect(deriveCharacter(equipped, catalog).weaponMasteryLimit.computed).toBe(0);
    });
  });

  describe("homebrew skills", () => {
    const JUGGLING = { name: "Juggling", source: "HB" };
    const CARTOGRAPHY = { name: "Cartography", source: "HB" };
    const withHeld = (
      held: CharacterDefinition["proficiencies"]["skills"],
      traits: { ref: typeof JUGGLING; ability: "dex" | "wis" | "flat" }[],
      overrides: CharacterDefinition["overrides"] = {},
    ) =>
      deriveCharacter(
        { ...equipped, proficiencies: { ...equipped.proficiencies, skills: held }, overrides },
        { ...catalog, skills: [...catalog.skills, ...traits] },
      );

    it("derives an ability-based skill as a catalog skill is derived", () => {
      const block = withHeld(
        [{ ref: JUGGLING, level: "expertise" }],
        [{ ref: JUGGLING, ability: "dex" }],
      );

      expect(block.skills.find((skill) => skill.ref.name === "Juggling")).toMatchObject({
        ability: "dex",
        modifier: {
          computed: 9,
          terms: [
            { label: "Dexterity", value: 3 },
            { label: "Proficiency", value: 6 },
          ],
        },
      });
    });

    it("derives a flat skill from the character's number and level, naming the number", () => {
      const block = withHeld(
        [
          { ref: CARTOGRAPHY, level: "proficient", flat: 3 },
          { ref: JUGGLING, level: "none", flat: -1 },
        ],
        [
          { ref: CARTOGRAPHY, ability: "flat" },
          { ref: JUGGLING, ability: "flat" },
        ],
      );
      const named = (name: string) => block.skills.find((skill) => skill.ref.name === name);

      expect(named("Cartography")).toMatchObject({
        ability: null,
        modifier: {
          computed: 6,
          terms: [
            { label: "Flat bonus", value: 3 },
            { label: "Proficiency", value: 3 },
          ],
        },
        passive: { computed: 16 },
      });
      expect(named("Juggling")?.modifier.computed).toBe(-1);
    });

    it("reads a flat skill with no stored number as 0 and ignores a stray number on an ability skill", () => {
      const block = withHeld(
        [
          { ref: CARTOGRAPHY, level: "none" },
          { ref: JUGGLING, level: "none", flat: 9 },
        ],
        [
          { ref: CARTOGRAPHY, ability: "flat" },
          { ref: JUGGLING, ability: "dex" },
        ],
      );
      const named = (name: string) => block.skills.find((skill) => skill.ref.name === name);

      expect(named("Cartography")?.modifier.computed).toBe(0);
      expect(named("Juggling")?.modifier.computed).toBe(3);
    });

    it("folds an override keyed by the skill's reference", () => {
      const block = withHeld(
        [{ ref: JUGGLING, level: "none" }],
        [{ ref: JUGGLING, ability: "dex" }],
        { "skills.Juggling|HB.modifier": 7 },
      );

      expect(block.skills.find((skill) => skill.ref.name === "Juggling")?.modifier).toMatchObject({
        computed: 3,
        manual: 7,
      });
    });

    it("refuses a definition that still carries customSkills", () => {
      expect(characterDefinitionSchema.safeParse({ ...definition, customSkills: [] }).success).toBe(
        false,
      );
    });
  });

  describe("range and ammunition", () => {
    const ARROW = "arrow|phb";
    const SHORTBOW = { name: "Shortbow", source: "PHB" };
    const QUIVER = { name: "Arrows (20)", source: "PHB" };
    const LOOSE = { name: "Arrow", source: "PHB" };
    const bow = {
      ...LONGSWORD_TRAIT,
      range: { normal: 80, long: 320 },
      ammoType: ARROW,
      reload: 2,
    };
    const held = (ref: typeof SHORTBOW, quantity: number, carried = true) => ({
      ref,
      quantity,
      carried,
      equipped: false,
      attuned: false,
    });
    const archer = (...rest: ReturnType<typeof held>[]): CharacterDefinition => ({
      ...equipped,
      inventory: [{ ...held(SHORTBOW, 1), equipped: true }, ...rest],
    });
    const stocked = {
      ...catalog,
      weights: new Map<string, number | null>(
        [SHORTBOW, QUIVER, LOOSE, { name: "Energy Cell", source: "XDMG" }].map((ref) => [
          entryKey(ref),
          0,
        ]),
      ),
      weapons: new Map([[entryKey(SHORTBOW), bow]]),
      ammunition: new Map<string, AmmunitionTrait>([
        [entryKey(QUIVER), [{ uid: ARROW, count: 20 }]],
        [entryKey(LOOSE), [{ uid: ARROW, count: 1 }]],
      ]),
    };
    const shot = (definition: CharacterDefinition, catalogue = stocked) =>
      deriveCharacter(definition, catalogue).attacks[0];

    it("carries the range, the ammunition type and the reload from the weapon", () => {
      expect(shot(archer())).toMatchObject({
        range: { normal: 80, long: 320 },
        ammunition: { type: ARROW, stacks: [] },
        reload: 2,
      });
    });

    it("lists loose ammunition by inventory index and quantity, and leaves a pack out", () => {
      expect(shot(archer(held(QUIVER, 2), held(LOOSE, 3)))?.ammunition?.stacks).toEqual([
        { entry: 2, quantity: 3 },
      ]);
    });

    it("skips ammunition that is not carried", () => {
      expect(shot(archer(held(QUIVER, 2), held(LOOSE, 3, false)))?.ammunition?.stacks).toEqual([]);
    });

    it("matches a type that names no source against any source", () => {
      const cell = { name: "Energy Cell", source: "XDMG" };
      const laser = { ...bow, ammoType: "energy cell" };
      const block = shot(archer(held(cell, 4)), {
        ...stocked,
        weapons: new Map([[entryKey(SHORTBOW), laser]]),
        ammunition: new Map([[entryKey(cell), [{ uid: "energy cell|xdmg", count: 1 }]]]),
      });

      expect(block?.ammunition?.stacks).toEqual([{ entry: 1, quantity: 4 }]);
    });

    it("leaves a weapon that states none with null for each", () => {
      expect(deriveCharacter(equipped, catalog).attacks[0]).toMatchObject({
        range: null,
        ammunition: null,
        reload: null,
      });
    });
  });

  describe("ability scores from items", () => {
    const BELT = { name: "Belt of Hill Giant Strength", source: "DMG" };
    const AMULET = { name: "Amulet of Health", source: "DMG" };
    const worn = (ref: EntryRef, flags: { equipped?: boolean; attuned?: boolean }) => ({
      ref,
      quantity: 1,
      carried: true,
      equipped: flags.equipped ?? false,
      attuned: flags.attuned ?? false,
    });
    const abilities = new Map<string, ItemAbilityTrait>([
      [
        entryKey(BELT),
        { name: BELT.name, requiresAttunement: false, static: { str: 21 }, bonus: {} },
      ],
      [
        entryKey(AMULET),
        { name: AMULET.name, requiresAttunement: true, static: { con: 19 }, bonus: {} },
      ],
    ]);
    const itemCatalog = {
      ...catalog,
      itemAbilities: abilities,
      weights: new Map([...catalog.weights, [entryKey(BELT), 0], [entryKey(AMULET), 0]]),
    };
    const withItems = (inventory: CharacterDefinition["inventory"]) =>
      deriveCharacter({ ...definition, inventory }, itemCatalog);

    it("raises a lower score to the item's, naming the item as the term", () => {
      const block = withItems([worn(BELT, { equipped: true })]);
      expect(block.abilityScores.str).toEqual({
        computed: 21,
        manual: null,
        terms: [
          { label: "Base", value: 8 },
          { label: BELT.name, value: 13 },
        ],
      });
      expect(block.abilityModifiers.str.computed).toBe(5);
      expect(block.carryingCapacity.computed).toBe(315);
    });

    it("leaves a higher score alone", () => {
      const strong = deriveCharacter(
        {
          ...definition,
          abilityScores: { ...definition.abilityScores, str: 22 },
          inventory: [worn(BELT, { equipped: true })],
        },
        itemCatalog,
      );
      expect(strong.abilityScores.str.terms).toEqual([{ label: "Base", value: 22 }]);
    });

    it("waits for equipping, and for attunement where the item requires it", () => {
      expect(withItems([worn(BELT, {})]).abilityScores.str.computed).toBe(8);
      expect(withItems([worn(AMULET, { equipped: true })]).abilityScores.con.computed).toBe(14);
      const attuned = withItems([worn(AMULET, { equipped: true, attuned: true })]);
      expect(attuned.abilityScores.con.computed).toBe(19);
      expect(attuned.savingThrows.con.computed).toBe(4);
      expect(attuned.hitPointMaximum.computed).toBeGreaterThan(
        withItems([]).hitPointMaximum.computed,
      );
    });

    describe("hit points from a Constitution-setting item", () => {
      const atLevel = (levels: number) => ({
        ...definition,
        levels: Array.from({ length: levels }, () => ({
          class: definition.levels[0]?.class as EntryRef,
        })),
      });
      const maximum = (levels: number, inventory: CharacterDefinition["inventory"]) =>
        deriveCharacter({ ...atLevel(levels), inventory }, itemCatalog).hitPointMaximum.computed;
      const amulet = [worn(AMULET, { equipped: true, attuned: true })];

      it("starts from Constitution 14 and an item that sets 19", () => {
        const { abilityModifiers } = deriveCharacter(
          { ...definition, inventory: amulet },
          itemCatalog,
        );
        expect(definition.abilityScores.con).toBe(14);
        expect(abilityModifiers.con.computed).toBe(4);
      });

      it.each([2, 5, 11])("rises by 2 x level at level %i, from Constitution 14 to 19", (n) => {
        expect(maximum(n, amulet) - maximum(n, [])).toBe(2 * n);
      });

      it("adds nothing for an item that sets a score no higher than the character's own", () => {
        const strong = {
          ...atLevel(5),
          abilityScores: { ...definition.abilityScores, con: 20 },
        };
        const withAmulet = deriveCharacter({ ...strong, inventory: amulet }, itemCatalog);
        const without = deriveCharacter({ ...strong, inventory: [] }, itemCatalog);
        expect(withAmulet.hitPointMaximum.computed).toBe(without.hitPointMaximum.computed);
      });
    });

    it("keeps a manual override beside the computed score, which downstream numbers still read", () => {
      const overridden = deriveCharacter(
        {
          ...definition,
          inventory: [worn(BELT, { equipped: true })],
          overrides: { "abilityScores.str": 12 },
        },
        itemCatalog,
      );
      expect(overridden.abilityScores.str).toMatchObject({ computed: 21, manual: 12 });
      expect(overridden.abilityModifiers.str.computed).toBe(5);
    });
  });

  describe("an item whose ability score is a pick", () => {
    const DECK = { name: "Deck of Many Things", source: "DMG" };
    const choose = {
      from: ["str", "dex", "con", "int", "wis", "cha"] as const,
      count: 1,
      amount: 2,
    };
    const entry = (abilityPicks?: Ability[]) => ({
      ref: DECK,
      quantity: 1,
      carried: true,
      equipped: true,
      attuned: false,
      ...(abilityPicks && { abilityPicks }),
    });
    const pickCatalog = {
      ...catalog,
      weights: new Map([...catalog.weights, [entryKey(DECK), 0]]),
      itemAbilities: new Map<string, ItemAbilityTrait>([
        [
          entryKey(DECK),
          { name: DECK.name, requiresAttunement: false, static: {}, bonus: {}, choose },
        ],
      ]),
    };
    const withPicks = (abilityPicks?: Ability[]) =>
      deriveCharacter({ ...definition, inventory: [entry(abilityPicks)] }, pickCatalog);

    it("grants nothing until a pick is made, and says the entry waits on one", () => {
      const block = withPicks();
      expect(block.abilityScores.wis.computed).toBe(definition.abilityScores.wis);
      expect(block.pendingAbilityPicks).toEqual([{ entry: 0, from: choose.from, count: 1 }]);
    });

    it("raises the picked score as any item grant does, and a re-pick replaces it", () => {
      const first = withPicks(["wis"]);
      expect(first.abilityScores.wis.computed).toBe(definition.abilityScores.wis + 2);
      expect(first.abilityScores.wis.terms.at(-1)).toEqual({ label: DECK.name, value: 2 });
      expect(first.pendingAbilityPicks).toEqual([]);
      const again = withPicks(["str"]);
      expect(again.abilityScores.wis.computed).toBe(definition.abilityScores.wis);
      expect(again.abilityScores.str.computed).toBe(definition.abilityScores.str + 2);
    });

    it("counts only the picks the item offers, once each and no more than it allows", () => {
      const block = withPicks(["wis", "wis", "str"]);
      expect(block.abilityScores.wis.computed).toBe(definition.abilityScores.wis + 2);
      expect(block.abilityScores.str.computed).toBe(definition.abilityScores.str);
    });

    it("waits for equipping like any other grant", () => {
      const stowed = deriveCharacter(
        { ...definition, inventory: [{ ...entry(["wis"]), equipped: false }] },
        pickCatalog,
      );
      expect(stowed.abilityScores.wis.computed).toBe(definition.abilityScores.wis);
    });
  });

  describe("a used item's effect on its user", () => {
    const BOOTS = { name: "Boots of Speed", source: "DMG" };
    const POTION = { name: "Potion of Hill Giant Strength", source: "DMG" };
    const GAUNTLETS = { name: "Gauntlets of Ogre Power", source: "DMG" };
    const FIRE = { name: "Potion of Fire Resistance", source: "DMG" };
    const worn = (ref: EntryRef) => ({
      ref,
      quantity: 1,
      carried: true,
      equipped: true,
      attuned: true,
    });
    const itemCatalog = {
      ...catalog,
      weights: new Map([
        ...catalog.weights,
        [entryKey(BOOTS), 0],
        [entryKey(POTION), 0],
        [entryKey(GAUNTLETS), 0],
      ]),
      itemBonuses: new Map<string, ItemBonusTrait>([
        [
          entryKey(BOOTS),
          {
            name: BOOTS.name,
            requiresAttunement: true,
            ac: 0,
            save: 0,
            concentration: 0,
            spellAttack: 0,
            spellSaveDc: 0,
            spellDamage: 0,
            ...noEffects,
            speed: { multiply: { walk: 2 } },
          },
        ],
      ]),
      itemAbilities: new Map<string, ItemAbilityTrait>([
        [
          entryKey(GAUNTLETS),
          { name: GAUNTLETS.name, requiresAttunement: true, static: { str: 19 }, bonus: {} },
        ],
      ]),
    };
    const running = (item: { name: string; source: string }): CharacterState["activeEffects"] => [
      { name: item.name, item },
    ];
    const derive = (
      inventory: CharacterDefinition["inventory"],
      effects: CharacterState["activeEffects"] = [],
    ) =>
      deriveCharacter({ ...equipped, inventory }, itemCatalog, {
        activeEffects: effects,
        hitPointMaximumReduction: null,
        temporaryModifiers: [],
      });

    it("holds back the speed Boots of Speed print until their effect runs", () => {
      expect(derive([worn(BOOTS)]).speed.computed).toEqual({ walk: 30 });
      const active = derive([worn(BOOTS)], running(BOOTS));
      expect(active.speed.computed).toEqual({ walk: 60 });
      expect(active.speed.terms.map(({ label }) => label)).toContain(
        "Boots of Speed: walk 30 to 60",
      );
    });

    it("ends the effect of worn boots once they are taken off", () => {
      const off = { ...worn(BOOTS), equipped: false };
      expect(derive([off], running(BOOTS)).speed.computed).toEqual({ walk: 30 });
    });

    it("ends the effect of worn boots that are not attuned", () => {
      const unattuned = { ...worn(BOOTS), attuned: false };
      expect(derive([unattuned], running(BOOTS)).speed.computed).toEqual({ walk: 30 });
    });

    it("sets a score for a potion's effect, named by the potion, where it is the higher", () => {
      const base = derive([]).abilityScores.str.computed;
      expect(base).toBeLessThan(21);
      const block = derive([], running(POTION));
      expect(block.abilityScores.str.computed).toBe(21);
      expect(block.abilityScores.str.terms.at(-1)).toEqual({
        label: POTION.name,
        value: 21 - base,
      });
    });

    it("leaves a higher score alone, whether the potion or the worn item sets the lower", () => {
      const worn19 = derive([worn(GAUNTLETS)], running(POTION));
      expect(worn19.abilityScores.str.computed).toBe(21);
      expect(worn19.abilityScores.str.terms.map(({ label }) => label)).toEqual([
        "Base",
        GAUNTLETS.name,
        POTION.name,
      ]);
    });

    it("applies a consumable's resistance for as long as the effect runs, with no entry left", () => {
      const block = derive([], running(FIRE));
      expect(block.defenses.computed.resistances).toEqual([{ name: "fire", from: [FIRE.name] }]);
    });
  });

  describe("armor class and saves from items", () => {
    const noSpell = { spellAttack: 0, spellSaveDc: 0, spellDamage: 0, ...noEffects };
    const RING = { name: "Ring of Protection", source: "DMG" };
    const ORB = { name: "Orb of Skoraeus", source: "ToA" };
    const worn = (ref: EntryRef, flags: { equipped?: boolean; attuned?: boolean }) => ({
      ref,
      quantity: 1,
      carried: true,
      equipped: flags.equipped ?? false,
      attuned: flags.attuned ?? false,
    });
    const itemCatalog = {
      ...catalog,
      weights: new Map([...catalog.weights, [entryKey(RING), 0], [entryKey(ORB), 0]]),
      itemBonuses: new Map<string, ItemBonusTrait>([
        [
          entryKey(RING),
          {
            name: RING.name,
            requiresAttunement: true,
            ac: 1,
            save: 1,
            concentration: 0,
            ...noSpell,
          },
        ],
        [
          entryKey(ORB),
          {
            name: ORB.name,
            requiresAttunement: false,
            ac: 0,
            save: 0,
            concentration: 2,
            ...noSpell,
          },
        ],
      ]),
    };
    const withItems = (inventory: CharacterDefinition["inventory"]) =>
      deriveCharacter({ ...definition, inventory }, itemCatalog);
    const bare = withItems([]);

    it("adds a ring's bonus beside the armor, and to every save, as a term named for the item", () => {
      const block = withItems([worn(RING, { equipped: true, attuned: true })]);
      expect(block.armorClass.computed).toBe(bare.armorClass.computed + 1);
      expect(block.armorClass.terms.at(-1)).toEqual({ label: RING.name, value: 1 });
      for (const ability of ABILITIES) {
        expect(block.savingThrows[ability].computed).toBe(bare.savingThrows[ability].computed + 1);
        expect(block.savingThrows[ability].terms.at(-1)).toEqual({ label: RING.name, value: 1 });
      }
      expect(block.concentrationSave).toBeNull();
    });

    it("waits for equipping, and for attunement where the item requires it", () => {
      expect(withItems([worn(RING, { attuned: true })]).armorClass.computed).toBe(
        bare.armorClass.computed,
      );
      expect(withItems([worn(RING, { equipped: true })]).savingThrows.wis.computed).toBe(
        bare.savingThrows.wis.computed,
      );
    });

    it("adds a concentration bonus to the Constitution save and to no other save", () => {
      const block = withItems([worn(ORB, { equipped: true })]);
      expect(block.concentrationSave).toEqual({
        computed: bare.savingThrows.con.computed + 2,
        manual: null,
        terms: [...bare.savingThrows.con.terms, { label: ORB.name, value: 2 }],
      });
      expect(block.savingThrows.con.computed).toBe(bare.savingThrows.con.computed);
      expect(bare.concentrationSave).toBeNull();
    });

    it("drops a ring merged into a form, and restores it once the form ends", () => {
      const WOLF = { name: "Wolf", source: "MM" };
      const inventory = [worn(RING, { equipped: true, attuned: true })];
      const inForm = (held: Partial<CharacterState>) =>
        deriveCharacter({ ...definition, inventory }, itemCatalog, {
          ...defaultCharacterState(),
          ...held,
        });
      for (const held of [{ wildShape: WOLF }, { polymorph: WOLF }]) {
        const block = inForm(held);
        expect(block.armorClass).toEqual(bare.armorClass);
        expect(block.savingThrows).toEqual(bare.savingThrows);
      }
      expect(inForm({}).armorClass.computed).toBe(bare.armorClass.computed + 1);
    });

    it("keeps a manual override beside the computed value", () => {
      const block = deriveCharacter(
        {
          ...definition,
          inventory: [worn(RING, { equipped: true, attuned: true })],
          overrides: { armorClass: 20 },
        },
        itemCatalog,
      );
      expect(block.armorClass).toMatchObject({
        computed: bare.armorClass.computed + 1,
        manual: 20,
      });
    });
  });

  describe("spellcasting from items", () => {
    const WAND = { name: "Wand of the War Mage +2", source: "DMG" };
    const WOOD = { name: "Imbued Wood", source: "EFA" };
    const worn = (ref: EntryRef, flags: { equipped?: boolean; attuned?: boolean }) => ({
      ref,
      quantity: 1,
      carried: true,
      equipped: flags.equipped ?? false,
      attuned: flags.attuned ?? false,
    });
    const none = { ac: 0, save: 0, concentration: 0, ...noEffects };
    const itemCatalog = {
      ...catalog,
      weights: new Map([...catalog.weights, [entryKey(WAND), 0], [entryKey(WOOD), 0]]),
      itemBonuses: new Map<string, ItemBonusTrait>([
        [
          entryKey(WAND),
          {
            ...none,
            name: WAND.name,
            requiresAttunement: true,
            spellAttack: 2,
            spellSaveDc: 1,
            spellDamage: 0,
          },
        ],
        [
          entryKey(WOOD),
          {
            ...none,
            name: WOOD.name,
            requiresAttunement: false,
            spellAttack: 0,
            spellSaveDc: 0,
            spellDamage: 1,
          },
        ],
      ]),
    };
    const withItems = (inventory: CharacterDefinition["inventory"]) =>
      deriveCharacter({ ...definition, inventory }, itemCatalog);
    const bare = withItems([]);

    it("adds an attuned wand to each class's attack bonus and save DC as a term named for it", () => {
      const block = withItems([worn(WAND, { equipped: true, attuned: true })]);
      const [before] = bare.spellcasting;
      const [after] = block.spellcasting;
      expect(after?.attackBonus.computed).toBe((before?.attackBonus.computed ?? 0) + 2);
      expect(after?.attackBonus.terms.at(-1)).toEqual({ label: WAND.name, value: 2 });
      expect(after?.saveDc.computed).toBe((before?.saveDc.computed ?? 0) + 1);
      expect(after?.saveDc.terms.at(-1)).toEqual({ label: WAND.name, value: 1 });
      expect(block.spellDamageBonus).toBeNull();
    });

    it("waits for equipping, and for attunement where the item requires it", () => {
      expect(withItems([worn(WAND, { attuned: true })]).spellcasting).toEqual(bare.spellcasting);
      expect(withItems([worn(WAND, { equipped: true })]).spellcasting).toEqual(bare.spellcasting);
    });

    it("lists a damage bonus only while an item adds one", () => {
      expect(bare.spellDamageBonus).toBeNull();
      expect(withItems([worn(WOOD, { equipped: true })]).spellDamageBonus).toEqual({
        computed: 1,
        manual: null,
        terms: [{ label: WOOD.name, value: 1 }],
      });
    });

    it("keeps a manual override beside the computed bonus", () => {
      const block = deriveCharacter(
        {
          ...definition,
          inventory: [worn(WOOD, { equipped: true })],
          overrides: { spellDamageBonus: 3 },
        },
        itemCatalog,
      );
      expect(block.spellDamageBonus).toMatchObject({ computed: 1, manual: 3 });
    });
  });

  describe("traits from items", () => {
    const BOOTS = { name: "Boots of Doubling", source: "HB" };
    const CLOAK = { name: "Cloak of the Manta Ray", source: "DMG" };
    const PENNANT = { name: "Pennant of the Vind Rune", source: "FRHoF" };
    const MASTERY = { name: "Ioun Stone, Mastery", source: "DMG" };
    const LUCK = { name: "Stone of Good Luck", source: "DMG" };
    const BIB = { name: "Butcher's Bib", source: "EGW" };
    const BELT = { name: "Belt of Dwarvenkind", source: "DMG" };
    const BRACERS = { name: "Bracers of Archery", source: "DMG" };
    const KAS = { name: "Sword of Kas", source: "DMG" };
    const RING_A = { name: "Ring of Warding", source: "HB" };
    const RING_B = { name: "Ring of Warding II", source: "HB" };
    const RING_C = { name: "Ring of Warding III", source: "HB" };
    const GUARD_A = { name: "Guard Charm", source: "HB" };
    const GUARD_B = { name: "Guard Charm II", source: "HB" };
    const CURSED = { name: "Cursed Ward", source: "HB" };
    const FINS = { name: "Webbed Gloves", source: "HB" };
    const worn = (ref: EntryRef, attuned = true) => ({
      ref,
      quantity: 1,
      carried: true,
      equipped: true,
      attuned,
    });
    const trait = (
      ref: EntryRef & { name: string },
      effect: Partial<ItemBonusTrait>,
    ): [string, ItemBonusTrait] => [
      entryKey(ref),
      {
        name: ref.name,
        requiresAttunement: true,
        ac: 0,
        save: 0,
        concentration: 0,
        spellAttack: 0,
        spellSaveDc: 0,
        spellDamage: 0,
        ...noEffects,
        ...effect,
      },
    ];
    const items = [
      BOOTS,
      CLOAK,
      PENNANT,
      MASTERY,
      LUCK,
      BIB,
      BELT,
      BRACERS,
      KAS,
      RING_A,
      RING_B,
      RING_C,
      GUARD_A,
      GUARD_B,
      CURSED,
      FINS,
    ];
    const itemCatalog = {
      ...catalog,
      weights: new Map([...catalog.weights, ...items.map((ref) => [entryKey(ref), 0] as const)]),
      weapons: new Map<string, WeaponTrait>([
        ...catalog.weapons,
        [entryKey(KAS), { ...LONGSWORD_TRAIT, name: KAS.name }],
      ]),
      itemDefenses: new Map<string, ItemDefenseTrait>([
        [
          entryKey(BELT),
          { ...noDefenses, vulnerable: ["fire"], name: BELT.name, requiresAttunement: true },
        ],
      ]),
      itemBonuses: new Map<string, ItemBonusTrait>([
        trait(BOOTS, { speed: { multiply: { walk: 2 } } }),
        trait(CLOAK, { speed: { static: { swim: 60 }, equal: { fly: "walk" } } }),
        trait(PENNANT, { speed: { bonus: { "*": 5 } } }),
        trait(FINS, { speed: { bonus: { swim: 10 } } }),
        trait(MASTERY, { proficiencyBonus: 1 }),
        trait(LUCK, { abilityCheck: 1, save: 1 }),
        trait(BIB, { critThreshold: 19 }),
        trait(KAS, {
          critThreshold: 19,
          extraDamage: { dice: "1d6", type: "radiant", targetAlignment: "CE" },
        }),
        trait(BELT, { grantsLanguage: true }),
        trait(BRACERS, { grantsProficiency: true }),
        trait(RING_A, { save: 2, concentration: 2, stack: { group: "ward", cap: 3 } }),
        trait(GUARD_A, { ac: 2, stack: { group: "guard", cap: 3 } }),
        trait(GUARD_B, { ac: 2, stack: { group: "guard", cap: 1 } }),
        trait(CURSED, { ac: -1, stack: { group: "guard", cap: 3 } }),
        trait(RING_B, { save: 2, stack: { group: "ward", cap: 3 } }),
        trait(RING_C, { save: 2, stack: { group: "ward", cap: 3 } }),
      ]),
    };
    const withItems = (inventory: CharacterDefinition["inventory"]) =>
      deriveCharacter(
        { ...equipped, inventory: [...equipped.inventory, ...inventory] },
        itemCatalog,
      );
    const bare = withItems([]);

    it("multiplies, sets and matches speeds, naming the item in each term", () => {
      const block = withItems([worn(BOOTS), worn(CLOAK)]);
      expect(block.speed.computed).toEqual({ walk: 60, swim: 60, fly: 60 });
      expect(block.speed.terms).toEqual([
        { label: "Boots of Doubling: walk 30 to 60", value: 30 },
        { label: "Cloak of the Manta Ray: swim 0 to 60", value: 60 },
        { label: "Cloak of the Manta Ray: fly 0 to 60", value: 60 },
      ]);
    });

    it("keeps Roving's climbing and swimming speeds level with a walk an item raises", () => {
      const ranger = deriveCharacter(
        {
          ...equipped,
          houseRules: { optionalClassFeatures: true },
          inventory: [...equipped.inventory, worn(BOOTS)],
          levels: Array.from({ length: 6 }, () => ({ class: { name: "Ranger", source: "PHB" } })),
        },
        {
          ...itemCatalog,
          hitDice: new Map([...itemCatalog.hitDice, ["catalog|Ranger|PHB", 10 as const]]),
        },
      );
      expect(ranger.speed.computed).toEqual({ walk: 70, climb: 70, swim: 70 });
      expect(ranger.speed.terms.map((t) => t.label)).toEqual([
        "Roving: walk 30 to 35",
        "Roving: climb 0 to 35",
        "Roving: swim 0 to 35",
        "Boots of Doubling: walk 35 to 70",
        "Roving: climb 35 to 70",
        "Roving: swim 35 to 70",
      ]);
    });

    it("lets an item change one of Roving's speeds alone", () => {
      const ranger = deriveCharacter(
        {
          ...equipped,
          houseRules: { optionalClassFeatures: true },
          inventory: [...equipped.inventory, worn(FINS)],
          levels: Array.from({ length: 6 }, () => ({ class: { name: "Ranger", source: "PHB" } })),
        },
        {
          ...itemCatalog,
          hitDice: new Map([...itemCatalog.hitDice, ["catalog|Ranger|PHB", 10 as const]]),
        },
      );
      expect(ranger.speed.computed).toEqual({ walk: 35, climb: 35, swim: 45 });
    });

    it("adds a flat bonus to every speed the character has", () => {
      const block = withItems([worn(CLOAK), worn(PENNANT)]);
      expect(block.speed.computed).toEqual({ walk: 35, swim: 65, fly: 35 });
    });

    it("adds the item-raised proficiency bonus at total level to a feature's damage", () => {
      const warlock = { name: "Warlock", source: "PHB" };
      const levels = [
        ...Array.from({ length: 4 }, () => ({ class: ROGUE })),
        { class: warlock, subclass: { name: "The Genie", source: "TCE" } },
      ];
      const genieCatalog = {
        ...itemCatalog,
        hitDice: new Map([...hitDice, [entryKey(warlock), 8 as const]]),
      };
      const wrath = (inventory: CharacterDefinition["inventory"]) =>
        deriveCharacter(
          { ...equipped, levels, inventory },
          genieCatalog,
        ).unarmedStrike.featureDamage.find((damage) => damage.source === "Genie's Wrath")?.bonus;
      expect(wrath([])).toBe(3);
      expect(wrath([worn(MASTERY)])).toBe(4);
    });

    it("never lowers a speed a static or matching item sets", () => {
      const fast = { ...itemCatalog, speed: { walk: 40, swim: 80 } };
      const block = deriveCharacter({ ...equipped, inventory: [worn(CLOAK)] }, fast);
      expect(block.speed.computed).toEqual({ walk: 40, swim: 80, fly: 40 });
    });

    it("keeps the speed override beside the computed speeds", () => {
      const block = deriveCharacter(
        { ...equipped, inventory: [worn(BOOTS)], overrides: { speed: { walk: 10 } } },
        itemCatalog,
      );
      expect(block.speed).toMatchObject({ computed: { walk: 60 }, manual: { walk: 10 } });
    });

    it("lays a per-mode override over the computed speeds, so an untouched mode still moves", () => {
      const overrides = { "speed.fly": 20 };
      const bare = deriveCharacter({ ...equipped, overrides }, itemCatalog);
      const cloaked = deriveCharacter(
        { ...equipped, inventory: [worn(CLOAK)], overrides },
        itemCatalog,
      );
      expect(bare.speed.manual).toEqual({ ...bare.speed.computed, fly: 20 });
      expect(cloaked.speed.manual).toEqual({ ...cloaked.speed.computed, fly: 20 });
      expect(cloaked.speed.manual?.swim).toBe(60);
    });

    it("drops a refused or unknown mode alone, keeping the modes beside it", () => {
      const block = deriveCharacter(
        { ...equipped, overrides: { "speed.walk": 25, "speed.fly": -5, "speed.run": 40 } },
        itemCatalog,
      );
      expect(block.speed.manual).toEqual({ ...block.speed.computed, walk: 25 });
    });

    it("lays a per-mode override over a whole-speed one", () => {
      const block = deriveCharacter(
        { ...equipped, overrides: { speed: { walk: 10, swim: 5 }, "speed.walk": 25 } },
        itemCatalog,
      );
      expect(block.speed.manual).toEqual({ walk: 25, swim: 5 });
    });

    it("raises the proficiency bonus and everything it feeds, expertise doubling it", () => {
      const block = withItems([worn(MASTERY)]);
      expect(block.proficiencyBonus.computed).toBe(bare.proficiencyBonus.computed + 1);
      expect(block.proficiencyBonus.terms.at(-1)).toEqual({ label: MASTERY.name, value: 1 });
      const skill = (name: string) => block.skills.find((row) => row.ref.name === name);
      const before = (name: string) => bare.skills.find((row) => row.ref.name === name);
      expect(skill("Stealth")?.modifier.computed).toBe(
        (before("Stealth")?.modifier.computed ?? 0) + 2,
      );
      expect(skill("Stealth")?.modifier.terms.at(-1)).toEqual({ label: MASTERY.name, value: 2 });
      expect(skill("Stealth")?.passive.computed).toBe(
        (before("Stealth")?.passive.computed ?? 0) + 2,
      );
      expect(skill("Deception")?.modifier.computed).toBe(
        (before("Deception")?.modifier.computed ?? 0) + 1,
      );
      expect(skill("Perception")?.modifier).toEqual(before("Perception")?.modifier);
      const [after] = block.spellcasting;
      const [prior] = bare.spellcasting;
      expect(after?.saveDc.computed).toBe((prior?.saveDc.computed ?? 0) + 1);
      expect(after?.attackBonus.terms.at(-1)).toEqual({ label: MASTERY.name, value: 1 });
      expect(block.savingThrows.cha.computed).toBe(bare.savingThrows.cha.computed + 1);
      expect(block.savingThrows.str.computed).toBe(bare.savingThrows.str.computed);
    });

    it("sums a stack group's saving throw bonuses up to its cap, cutting the member that passes it", () => {
      const block = withItems([worn(RING_A), worn(RING_B), worn(RING_C)]);
      expect(block.savingThrows.str.computed).toBe(bare.savingThrows.str.computed + 3);
      expect(block.savingThrows.str.terms.slice(-2)).toEqual([
        { label: RING_A.name, value: 2 },
        { label: RING_B.name, value: 1 },
      ]);
    });

    it("holds a stack group's cap across the save and concentration bonuses of one roll", () => {
      const block = withItems([worn(RING_A)]);
      expect(block.concentrationSave?.terms.slice(-2)).toEqual([
        { label: RING_A.name, value: 2 },
        { label: RING_A.name, value: 1 },
      ]);
    });

    it("drops a stacked armor class bonus past its cap and lets a penalty through", () => {
      const ac = (refs: EntryRef[]) => withItems(refs.map((ref) => worn(ref))).armorClass;
      expect(ac([GUARD_A, GUARD_B]).computed).toBe(bare.armorClass.computed + 2);
      expect(ac([GUARD_A, GUARD_B]).terms.slice(-1)).toEqual([{ label: GUARD_A.name, value: 2 }]);
      expect(ac([GUARD_A, CURSED]).computed).toBe(bare.armorClass.computed + 1);
    });

    it("counts a stack group's bonuses in full under its cap", () => {
      const block = withItems([worn(RING_A)]);
      expect(block.savingThrows.str.computed).toBe(bare.savingThrows.str.computed + 2);
    });

    it("adds an ability check bonus to every skill and to initiative, not to the modifiers", () => {
      const block = withItems([worn(LUCK)]);
      for (const [index, skill] of block.skills.entries()) {
        expect(skill.modifier.computed).toBe((bare.skills[index]?.modifier.computed ?? 0) + 1);
        expect(skill.modifier.terms.at(-1)).toEqual({ label: LUCK.name, value: 1 });
        expect(skill.passive.computed).toBe((bare.skills[index]?.passive.computed ?? 0) + 1);
      }
      expect(block.initiative.computed).toBe(bare.initiative.computed + 1);
      expect(block.abilityModifiers).toEqual(bare.abilityModifiers);
      const juggler = deriveCharacter(
        {
          ...equipped,
          inventory: [...equipped.inventory, worn(LUCK)],
          proficiencies: {
            ...equipped.proficiencies,
            skills: [{ ref: { name: "Juggling", source: "HB" }, level: "none" }],
          },
        },
        {
          ...itemCatalog,
          skills: [
            ...itemCatalog.skills,
            { ref: { name: "Juggling", source: "HB" }, ability: "dex" as const },
          ],
        },
      );
      expect(
        juggler.skills.find((skill) => skill.ref.name === "Juggling")?.modifier.terms.at(-1),
      ).toEqual({
        label: LUCK.name,
        value: 1,
      });
    });

    it("lowers the critical threshold of every weapon attack and shows a plain 20 otherwise", () => {
      expect(bare.attacks.every((attack) => attack.critThreshold.computed === 20)).toBe(true);
      const block = withItems([worn(BIB)]);
      expect(block.attacks.length).toBeGreaterThan(0);
      for (const attack of block.attacks) {
        expect(attack.critThreshold.computed).toBe(19);
        expect(attack.critThreshold.terms).toEqual([
          { label: "Base", value: 20 },
          { label: BIB.name, value: -1 },
        ]);
      }
    });

    it("lowers the unarmed strike's threshold for an item that is not a weapon, not for a weapon item", () => {
      expect(withItems([worn(BIB)]).unarmedStrike.critThreshold.computed).toBe(19);
      expect(withItems([worn(KAS)]).unarmedStrike.critThreshold.computed).toBe(20);
    });

    it("lowers a weapon item's threshold for its own attack alone", () => {
      const block = withItems([worn(KAS)]);
      const sword = block.attacks.find((attack) => attack.entry === equipped.inventory.length);
      expect(sword?.critThreshold.computed).toBe(19);
      const others = block.attacks.filter((attack) => attack !== sword);
      expect(others.length).toBeGreaterThan(0);
      expect(others.every((attack) => attack.critThreshold.computed === 20)).toBe(true);
    });

    it("keeps the lower of an item's and a feature's threshold, the feature's on a tie", () => {
      const champion = (level: number, bib: number) =>
        deriveCharacter(
          {
            ...equipped,
            inventory: [...equipped.inventory, worn(BIB)],
            levels: Array.from({ length: level }, (_, index) => ({
              class: { name: "Fighter", source: "PHB" },
              ...(index === 0 ? { subclass: { name: "Champion", source: "PHB" } } : {}),
            })),
          },
          {
            ...itemCatalog,
            itemBonuses: new Map([...itemCatalog.itemBonuses, trait(BIB, { critThreshold: bib })]),
            hitDice: new Map([
              ...itemCatalog.hitDice,
              [entryKey({ name: "Fighter", source: "PHB" }), 10 as const],
            ]),
          },
        ).unarmedStrike.critThreshold;
      expect(champion(15, 19)).toEqual({
        computed: 18,
        manual: null,
        terms: [
          { label: "Base", value: 20 },
          { label: "Superior Critical", value: -2 },
        ],
      });
      expect(champion(3, 18).terms).toEqual([
        { label: "Base", value: 20 },
        { label: BIB.name, value: -2 },
      ]);
      expect(champion(3, 19).terms).toEqual([
        { label: "Base", value: 20 },
        { label: "Improved Critical", value: -1 },
      ]);
    });

    it("lists a weapon item's extra damage on its own attack alone, named for the item", () => {
      const block = withItems([worn(KAS)]);
      const sword = block.attacks.find((attack) => attack.entry === equipped.inventory.length);
      expect(sword?.extraDamage).toEqual([
        { source: KAS.name, dice: "1d6", type: "radiant", targetAlignment: "CE" },
      ]);
      expect(
        block.attacks.filter((attack) => attack !== sword).flatMap((a) => a.extraDamage ?? []),
      ).toEqual([]);
      expect(block.unarmedStrike.extraDamage).toEqual([]);
      expect(bare.attacks.flatMap((attack) => attack.extraDamage ?? [])).toEqual([]);
    });

    it("lists an item's vulnerability", () => {
      const block = withItems([worn(BELT)]);
      expect(block.defenses.computed.vulnerabilities).toEqual([
        { name: "fire", from: [BELT.name] },
      ]);
    });

    describe("a proficiency or a language the item flags without naming", () => {
      const at = equipped.inventory.length;
      const DWARVISH = { name: "Dwarvish", source: "PHB" };

      it("grants nothing until the entry stores a pick, and says the grant waits on one", () => {
        const block = withItems([worn(BELT), worn(BRACERS)]);
        expect(block.itemGrants.computed).toEqual({
          skills: [],
          proficiencies: [],
          languages: [],
          pending: [
            { entry: at, item: BELT.name, kind: "language" },
            { entry: at + 1, item: BRACERS.name, kind: "proficiency" },
          ],
        });
      });

      it("lists the picked language and proficiency with the item as the source", () => {
        const block = withItems([
          { ...worn(BELT), languagePick: DWARVISH },
          { ...worn(BRACERS), proficiencyPick: "Longbow" },
        ]);
        expect(block.itemGrants.computed).toEqual({
          skills: [],
          proficiencies: [{ name: "Longbow", from: BRACERS.name }],
          languages: [{ name: "Dwarvish", from: BELT.name }],
          pending: [],
        });
      });

      it("drops the pick again when the item is unequipped", () => {
        const stowed = withItems([
          { ...worn(BELT), languagePick: DWARVISH, equipped: false },
          { ...worn(BRACERS), proficiencyPick: "Longbow", equipped: false },
        ]);
        expect(stowed.itemGrants).toEqual(bare.itemGrants);
      });

      it("drops the pick when an item that needs attunement is not attuned", () => {
        const unattuned = withItems([{ ...worn(BELT, false), languagePick: DWARVISH }]);
        expect(unattuned.itemGrants).toEqual(bare.itemGrants);
      });
    });

    it("waits for equipping, and for attunement where the item requires it", () => {
      const idle = [
        worn(BOOTS, false),
        worn(MASTERY, false),
        worn(LUCK, false),
        worn(BIB, false),
        worn(BELT, false),
        worn(BRACERS, false),
      ];
      expect(withItems(idle)).toEqual({ ...bare, attacks: bare.attacks });
      const carried = items.map((ref) => ({ ...worn(ref), equipped: false }));
      expect(withItems(carried).speed).toEqual(bare.speed);
      expect(withItems(carried).itemGrants).toEqual(bare.itemGrants);
    });

    describe("skills", () => {
      const CAP = { name: "Cap of Watching", source: "HOMEBREW" };
      const MASK = { name: "Mask of Shadows", source: "HOMEBREW" };
      const skillItem = (
        ref: EntryRef & { name: string },
        skills: string[],
        expertise: string[],
        requiresAttunement = true,
      ): [string, ItemSkillTrait] => [
        entryKey(ref),
        { name: ref.name, requiresAttunement, skills, expertise },
      ];
      const skilled = {
        ...itemCatalog,
        weights: new Map([...itemCatalog.weights, [entryKey(CAP), 0], [entryKey(MASK), 0]]),
        itemSkills: new Map<string, ItemSkillTrait>([
          skillItem(CAP, ["perception"], ["perception"]),
          skillItem(MASK, [], ["stealth"], false),
        ]),
      };
      const trained = (...names: (typeof PERCEPTION)[]): CharacterDefinition => ({
        ...equipped,
        proficiencies: {
          ...equipped.proficiencies,
          skills: names.map((ref) => ({ ref, level: "proficient" as const })),
        },
      });
      const modifier = (block: CharacterDerived, name: string) =>
        block.skills.find((skill) => skill.ref.name === name)?.modifier.computed;
      const wearing = (definition: CharacterDefinition, ...entries: ReturnType<typeof worn>[]) =>
        deriveCharacter(
          { ...definition, inventory: [...definition.inventory, ...entries] },
          skilled,
        );

      it("grants proficiency while the item is worn, naming the item and not a feat", () => {
        const bare = wearing(trained());
        const block = wearing(trained(), worn(CAP));
        expect(modifier(block, "Perception")).toBe((modifier(bare, "Perception") ?? 0) + 3);
        expect(block.itemGrants.computed.skills).toEqual([
          { ref: PERCEPTION, level: "proficient", from: [CAP.name] },
        ]);
        expect(block.featGrants.computed.skills).toEqual([]);
      });

      it("raises the proficiency to expertise only where the wearer is proficient another way", () => {
        const block = wearing(trained(PERCEPTION), worn(CAP));
        expect(block.itemGrants.computed.skills).toEqual([
          { ref: PERCEPTION, level: "expertise", from: [CAP.name] },
        ]);
        expect(modifier(block, "Perception")).toBe(
          (modifier(wearing(trained(PERCEPTION)), "Perception") ?? 0) + 3,
        );
      });

      it("grants no expertise in a skill the wearer is not proficient in", () => {
        const block = wearing(trained(), worn(MASK));
        expect(block.itemGrants.computed.skills).toEqual([]);
        expect(modifier(block, "Stealth")).toBe(modifier(wearing(trained()), "Stealth"));
        const proficient = wearing(trained(STEALTH), worn(MASK));
        expect(proficient.itemGrants.computed.skills).toEqual([
          { ref: STEALTH, level: "expertise", from: [MASK.name] },
        ]);
      });

      it("counts proficiency another worn item grants toward expertise", () => {
        const block = wearing(trained(), worn(CAP), worn(MASK));
        expect(block.itemGrants.computed.skills.map((skill) => skill.ref.name)).toEqual([
          "Perception",
        ]);
        const both = {
          ...skilled,
          itemSkills: new Map<string, ItemSkillTrait>([
            skillItem(CAP, ["stealth"], []),
            skillItem(MASK, [], ["stealth"], false),
          ]),
        };
        const stacked = deriveCharacter(
          { ...trained(), inventory: [...equipped.inventory, worn(CAP), worn(MASK)] },
          both,
        );
        expect(stacked.itemGrants.computed.skills).toEqual([
          { ref: STEALTH, level: "expertise", from: [CAP.name, MASK.name] },
        ]);
      });

      it("leaves with the item when it is unequipped, or unattuned where it requires attunement", () => {
        const bare = wearing(trained());
        expect(wearing(trained(), { ...worn(CAP), equipped: false })).toEqual(bare);
        expect(wearing(trained(), worn(CAP, false)).itemGrants).toEqual(bare.itemGrants);
        expect(
          wearing(trained(STEALTH), worn(MASK, false)).itemGrants.computed.skills,
        ).toHaveLength(1);
      });
    });

    it("keeps the proficiency bonus override beside the computed value", () => {
      const block = deriveCharacter(
        { ...equipped, inventory: [worn(MASTERY)], overrides: { proficiencyBonus: 9 } },
        itemCatalog,
      );
      expect(block.proficiencyBonus).toMatchObject({ computed: 4, manual: 9 });
    });
  });

  describe("armor's Stealth penalty and Strength requirement", () => {
    const PLATE = { name: "Plate Armor", source: "XPHB" };
    const MITHRAL = { name: "Mithral Armor", source: "DMG" };
    const burdens = new Map<string, ArmorBurdenTrait>([
      [
        entryKey(PLATE),
        { name: PLATE.name, requiresAttunement: false, stealth: true, strength: 15 },
      ],
      [
        entryKey(MITHRAL),
        { name: MITHRAL.name, requiresAttunement: true, stealth: true, strength: 13 },
      ],
    ]);
    const entry = (ref: EntryRef, flags: { equipped?: boolean; attuned?: boolean } = {}) => ({
      ref,
      quantity: 1,
      carried: true,
      equipped: flags.equipped ?? true,
      attuned: flags.attuned ?? false,
    });
    const withBurdens = {
      ...catalog,
      armorBurdens: burdens,
      armor: new Map<string, ArmorTrait>(),
      weights: new Map([...catalog.weights, [entryKey(PLATE), 65], [entryKey(MITHRAL), 20]]),
    };
    const derive = (inventory: CharacterDefinition["inventory"], abilityScores = {}) =>
      deriveCharacter(
        {
          ...definition,
          inventory,
          abilityScores: { ...definition.abilityScores, ...abilityScores },
        },
        withBurdens,
      );

    it("marks Stealth with disadvantage, naming the armor, while it is worn", () => {
      expect(derive([entry(PLATE)]).rollEffects.computed).toEqual([
        { source: PLATE.name, mode: "disadvantage", roll: "skill", target: "Stealth" },
      ]);
      expect(derive([entry(PLATE, { equipped: false })]).rollEffects.computed).toEqual([]);
    });

    it("cuts walking speed by 10 feet below the required Strength, as a term naming the armor", () => {
      const slowed = derive([entry(PLATE)], { str: 14 }).speed;
      expect(slowed.computed.walk).toBe(20);
      expect(slowed.terms).toEqual([{ label: "Plate Armor: Strength 15 required", value: -10 }]);
    });

    it("leaves speed alone at or above the required Strength", () => {
      expect(derive([entry(PLATE)], { str: 15 }).speed.terms).toEqual([]);
      expect(derive([entry(PLATE)], { str: 15 }).speed.computed.walk).toBe(30);
    });

    it("waits for attunement where the armor requires it", () => {
      const unattuned = derive([entry(MITHRAL)], { str: 8 });
      expect(unattuned.speed.computed.walk).toBe(30);
      expect(unattuned.rollEffects.computed).toEqual([]);
      const attuned = derive([entry(MITHRAL, { attuned: true })], { str: 8 });
      expect(attuned.speed.computed.walk).toBe(20);
      expect(attuned.rollEffects.computed).toHaveLength(1);
    });

    it("never takes walking speed below zero", () => {
      const slow = { ...withBurdens, speed: { walk: 5 } };
      const block = deriveCharacter({ ...definition, inventory: [entry(PLATE)] }, slow);
      expect(block.speed.computed.walk).toBe(0);
      expect(block.speed.terms).toEqual([
        { label: "Plate Armor: Strength 15 required", value: -5 },
      ]);
    });
  });

  describe("advantage and disadvantage from items", () => {
    const MANTLE = { name: "Mantle of Spell Resistance", source: "DMG" };
    const BOOTS_OF_ELVENKIND = { name: "Boots of Elvenkind", source: "DMG" };
    const advantages = new Map<string, ItemAdvantageTrait>([
      [
        entryKey(MANTLE),
        {
          name: MANTLE.name,
          requiresAttunement: true,
          effects: [{ mode: "advantage", roll: "save", condition: "against spells" }],
        },
      ],
      [
        entryKey(BOOTS_OF_ELVENKIND),
        {
          name: BOOTS_OF_ELVENKIND.name,
          requiresAttunement: false,
          effects: [{ mode: "advantage", roll: "skill", target: "Stealth" }],
        },
      ],
    ]);
    const entry = (ref: EntryRef, flags: { equipped?: boolean; attuned?: boolean }) => ({
      ref,
      quantity: 1,
      carried: true,
      equipped: flags.equipped ?? false,
      attuned: flags.attuned ?? false,
    });
    const effectsOf = (inventory: CharacterDefinition["inventory"], overrides = {}) =>
      deriveCharacter(
        { ...equipped, inventory, overrides },
        {
          ...catalog,
          weights: new Map([
            ...catalog.weights,
            ...[...advantages.keys()].map((key) => [key, 0] as const),
          ]),
          itemAdvantages: advantages,
        },
      ).rollEffects;

    it("lists each effect of an equipped, attuned item beside the item that grants it", () => {
      const worn = [
        entry(MANTLE, { equipped: true, attuned: true }),
        entry(BOOTS_OF_ELVENKIND, { equipped: true }),
      ];
      expect(effectsOf(worn).computed).toEqual([
        { source: MANTLE.name, mode: "advantage", roll: "save", condition: "against spells" },
        { source: BOOTS_OF_ELVENKIND.name, mode: "advantage", roll: "skill", target: "Stealth" },
      ]);
    });

    it("waits for equipping, and for attunement where the item requires it", () => {
      expect(effectsOf([entry(MANTLE, { attuned: true })]).computed).toEqual([]);
      expect(effectsOf([entry(MANTLE, { equipped: true })]).computed).toEqual([]);
      expect(effectsOf([entry(BOOTS_OF_ELVENKIND, { attuned: true })]).computed).toEqual([]);
      expect(effectsOf([entry(BOOTS_OF_ELVENKIND, { equipped: true })]).computed).toHaveLength(1);
    });

    it("lists nothing for an item the mapping does not name", () => {
      expect(effectsOf([entry(LONGSWORD, { equipped: true, attuned: true })]).computed).toEqual([]);
    });

    it("keeps an override beside the computed list", () => {
      const field = effectsOf([entry(BOOTS_OF_ELVENKIND, { equipped: true })], {
        rollEffects: [],
      });
      expect(field.computed).toHaveLength(1);
      expect(field.manual).toEqual([]);
    });
  });

  describe("defenses", () => {
    const DWARF = { name: "Dwarf", source: "PHB" };
    const HILL = { name: "Hill", source: "PHB" };
    const RING = { name: "Ring of Poison Resistance", source: "DMG" };
    const PERIAPT = { name: "Periapt of Proof against Poison", source: "DMG" };
    const hillDwarf = (inventory: CharacterDefinition["inventory"]): CharacterDefinition => ({
      ...definition,
      race: DWARF,
      subrace: HILL,
      inventory,
    });
    const worn = (ref: EntryRef, flags: { equipped?: boolean; attuned?: boolean }) => ({
      ref,
      quantity: 1,
      carried: true,
      equipped: flags.equipped ?? false,
      attuned: flags.attuned ?? false,
    });
    const defended = {
      ...catalog,
      weights: new Map([...catalog.weights, [entryKey(RING), 0], [entryKey(PERIAPT), 0]]),
      raceDefenses: { ...noDefenses, resist: ["poison"] },
      itemDefenses: new Map<string, ItemDefenseTrait>([
        [
          entryKey(RING),
          {
            resist: ["poison"],
            immune: [],
            conditionImmune: [],
            vulnerable: [],
            name: RING.name,
            requiresAttunement: true,
          },
        ],
        [
          entryKey(PERIAPT),
          {
            resist: [],
            immune: ["poison"],
            conditionImmune: ["poisoned"],
            vulnerable: [],
            name: PERIAPT.name,
            requiresAttunement: false,
          },
        ],
      ]),
    };
    const defensesOf = (inventory: CharacterDefinition["inventory"]) =>
      deriveCharacter(hillDwarf(inventory), defended).defenses.computed;

    it("names the race and subrace that grant a resistance", () => {
      expect(defensesOf([])).toEqual({
        resistances: [{ name: "poison", from: ["Dwarf (Hill)"] }],
        damageImmunities: [],
        conditionImmunities: [],
        vulnerabilities: [],
        resistanceChoice: null,
      });
    });

    it("grants a race's choice of resistance once the definition picks one it offers", () => {
      const choosing = {
        ...defended,
        raceDefenses: { ...noDefenses, resist: ["poison"], resistChoice: ["acid", "fire"] },
      };
      const picking = (raceResistance?: string) =>
        deriveCharacter({ ...hillDwarf([]), raceResistance }, choosing).defenses.computed;

      expect(picking("fire")).toMatchObject({
        resistances: [
          { name: "poison", from: ["Dwarf (Hill)"] },
          { name: "fire", from: ["Dwarf (Hill)"] },
        ],
        resistanceChoice: null,
      });
      const waiting = { from: "Dwarf (Hill)", options: ["acid", "fire"] };
      expect(picking()).toMatchObject({
        resistances: [{ name: "poison" }],
        resistanceChoice: waiting,
      });
      expect(picking("cold")).toMatchObject({
        resistances: [{ name: "poison" }],
        resistanceChoice: waiting,
      });
    });

    it("lists a type granted twice once, naming both sources", () => {
      expect(defensesOf([worn(RING, { equipped: true, attuned: true })]).resistances).toEqual([
        { name: "poison", from: ["Dwarf (Hill)", RING.name] },
      ]);
    });

    it("grants an attunement item's defenses only while equipped and attuned", () => {
      const raceOnly = [{ name: "poison", from: ["Dwarf (Hill)"] }];
      expect(defensesOf([worn(RING, { equipped: true })]).resistances).toEqual(raceOnly);
      expect(defensesOf([worn(RING, { attuned: true })]).resistances).toEqual(raceOnly);
    });

    it("grants any other item's defenses only while equipped", () => {
      expect(defensesOf([worn(PERIAPT, { attuned: true })]).damageImmunities).toEqual([]);
      expect(defensesOf([worn(PERIAPT, { equipped: true })])).toMatchObject({
        damageImmunities: [{ name: "poison", from: [PERIAPT.name] }],
        conditionImmunities: [{ name: "poisoned", from: [PERIAPT.name] }],
      });
    });

    it("parses as the derived block's defenses", () => {
      const block = deriveCharacter(hillDwarf([worn(PERIAPT, { equipped: true })]), defended);
      expect(characterDerivedSchema.parse(block).defenses.manual).toBeNull();
    });
  });

  it("reads initiative off Dexterity alone", () => {
    expect(derived.initiative.computed).toBe(3);
  });

  it("carries terms that sum to each value it derives from a score or a level", () => {
    for (const field of [
      derived.initiative,
      derived.proficiencyBonus,
      derived.hitPointMaximum,
      ...Object.values(derived.abilityModifiers),
    ]) {
      expect(field.terms.length).toBeGreaterThan(0);
      expect(field.terms.reduce((sum, term) => sum + term.value, 0)).toBe(field.computed);
    }
  });

  it("sets a save DC and attack bonus per caster class, and skips a class that does not cast", () => {
    expect(derived.spellcasting).toEqual([
      {
        class: WARLOCK,
        ability: "cha",
        saveDc: {
          computed: 14,
          manual: null,
          terms: [
            { label: "Base", value: 8 },
            { label: "Charisma", value: 3 },
            { label: "Proficiency", value: 3 },
          ],
        },
        attackBonus: {
          computed: 6,
          manual: null,
          terms: [
            { label: "Charisma", value: 3 },
            { label: "Proficiency", value: 3 },
          ],
        },
        preparedSpells: { computed: 4, manual: null, terms: [] },
      },
    ]);
  });

  describe("senses", () => {
    const withDice = (extra: SenseGrant[] = []) => ({
      ...catalog,
      raceSenses: extra,
      hitDice: new Map<string, 6 | 8 | 10 | 12>([
        ...catalog.hitDice,
        ["catalog|Ranger|PHB", 10],
        ["catalog|Cleric|PHB", 8],
        ["catalog|Sorcerer|PHB", 6],
      ]),
    });
    const GOGGLES = { name: "Goggles of Night", source: "DMG" };
    const HELM = { name: "Helm of Devil's Sight", source: "HB" };
    const FIGHTING = { name: "Blind Fighting", source: "XPHB" };
    const worn = (ref: EntryRef, flags: { attuned?: boolean } = {}) => ({
      ref,
      quantity: 1,
      carried: true,
      equipped: true,
      attuned: flags.attuned ?? false,
    });
    const senseCatalog: typeof catalog = {
      ...catalog,
      weights: new Map([...catalog.weights, [entryKey(GOGGLES), 0], [entryKey(HELM), 0]]),
      raceSenses: [{ name: "darkvision", range: 60 }],
      itemSenses: new Map<string, ItemSenseTrait>([
        [
          entryKey(GOGGLES),
          {
            name: GOGGLES.name,
            requiresAttunement: false,
            senses: [{ name: "darkvision", range: 60 }],
          },
        ],
        [
          entryKey(HELM),
          {
            name: HELM.name,
            requiresAttunement: true,
            senses: [
              { name: "darkvision", range: 120 },
              { name: "truesight", range: 10 },
            ],
          },
        ],
      ]),
      featGrants: new Map([
        [
          entryKey(FIGHTING),
          {
            ...noFeatGrants,
            name: FIGHTING.name,
            senses: [{ name: "blindsight" as const, range: 10 }],
          },
        ],
      ]),
    };
    const sensesOf = (
      inventory: CharacterDefinition["inventory"],
      feats: CharacterDefinition["feats"] = [],
    ) => deriveCharacter({ ...equipped, inventory, feats }, senseCatalog).senses.computed;

    it("lists the race's sense, citing the race", () => {
      expect(sensesOf([])).toEqual([
        { name: "darkvision", range: 60, from: [raceSummary(equipped)] },
      ]);
    });

    it("names a homebrew subrace by its row, in the senses and the defenses", () => {
      const starlit = { ...equipped, subrace: { homebrewId: "hb_01" } };
      const names = new Map([["hb_01", "Starlit"]]);
      const derived = deriveCharacter(starlit, senseCatalog, undefined, names);
      expect(derived.senses.computed[0]?.from).toEqual([raceSummary(starlit, names)]);
      expect(raceSummary(starlit, names)).toContain("(Starlit)");
      const defended = deriveCharacter(
        starlit,
        { ...senseCatalog, raceDefenses: { ...senseCatalog.raceDefenses, resist: ["fire"] } },
        undefined,
        names,
      );
      expect(defended.defenses.computed.resistances).toEqual([
        { name: "fire", from: ["Half-Elf (Starlit)"] },
      ]);
    });

    it("lists a feat's sense, in the order senses are listed", () => {
      expect(sensesOf([], [{ ref: FIGHTING }])).toEqual([
        { name: "blindsight", range: 10, from: ["Blind Fighting"] },
        { name: "darkvision", range: 60, from: [raceSummary(equipped)] },
      ]);
    });

    it("keeps the longer range where two sources grant one sense, and names both", () => {
      expect(sensesOf([worn(GOGGLES), worn(HELM, { attuned: true })])).toEqual([
        {
          name: "darkvision",
          range: 120,
          from: [raceSummary(equipped), GOGGLES.name, HELM.name],
        },
        { name: "truesight", range: 10, from: [HELM.name] },
      ]);
    });

    it("waits on attunement and on being equipped", () => {
      expect(sensesOf([worn(HELM)]).map(({ name }) => name)).toEqual(["darkvision"]);
      expect(sensesOf([{ ...worn(GOGGLES), equipped: false }]).map(({ from }) => from)).toEqual([
        [raceSummary(equipped)],
      ]);
    });

    const gloomStalker = (count: number): CharacterDefinition => ({
      ...equipped,
      levels: Array.from({ length: count }, (_, index) => ({
        class: { name: "Ranger", source: "PHB" },
        ...(index >= 2 && { subclass: { name: "Gloom Stalker", source: "XGE" } }),
      })),
    });

    it("gives Umbral Sight 60 feet, or 30 more than the race's, and names both", () => {
      const sight = (raceSenses: SenseGrant[]) =>
        deriveCharacter(gloomStalker(3), { ...senseCatalog, ...withDice(raceSenses) }).senses
          .computed;
      expect(sight([])).toEqual([{ name: "darkvision", range: 60, from: ["Umbral Sight"] }]);
      expect(sight([{ name: "darkvision", range: 60 }])).toEqual([
        { name: "darkvision", range: 90, from: [raceSummary(gloomStalker(3)), "Umbral Sight"] },
      ]);
      const early = deriveCharacter(gloomStalker(2), { ...senseCatalog, ...withDice() });
      expect(early.senses.computed).toEqual([]);
    });

    it("gives a Twilight Cleric 300 feet and a Shadow Sorcerer 120 from first level", () => {
      const first = (className: string, subclass: string, source = "XGE"): CharacterDefinition => ({
        ...equipped,
        levels: [
          {
            class: { name: className, source: "PHB" },
            subclass: { name: subclass, source },
          },
        ],
      });
      const range = (definition: CharacterDefinition) =>
        deriveCharacter(definition, { ...senseCatalog, ...withDice() }).senses.computed;
      expect(range(first("Cleric", "Twilight Domain", "TCE"))).toEqual([
        { name: "darkvision", range: 300, from: ["Eyes of Night"] },
      ]);
      expect(range(first("Sorcerer", "Shadow Magic"))).toEqual([
        { name: "darkvision", range: 120, from: ["Eyes of the Dark"] },
      ]);
    });

    it("gives Devil's Sight and Blind Fighting from the options a character took", () => {
      const options = [
        { ref: { name: "Devil's Sight", source: "PHB" } },
        { ref: { name: "Blind Fighting", source: "TCE" } },
      ] as CharacterDefinition["optionalFeatures"];
      expect(
        deriveCharacter(
          { ...equipped, optionalFeatures: options },
          {
            ...senseCatalog,
            raceSenses: [],
          },
        ).senses.computed,
      ).toEqual([
        { name: "blindsight", range: 10, from: ["Blind Fighting"] },
        { name: "darkvision", range: 120, from: ["Devil's Sight"] },
      ]);
    });
  });

  describe("speed from class features", () => {
    it("raises the walk for Aura of Alacrity at 7th level, naming it", () => {
      const levelled = (className: string, classSource: string, subclass: string, count: number) =>
        deriveCharacter(
          {
            ...equipped,
            levels: Array.from({ length: count }, () => ({
              class: { name: className, source: classSource },
              subclass: { name: subclass, source: "TCE" },
            })),
          },
          {
            ...catalog,
            hitDice: new Map<string, 6 | 8 | 10 | 12>([
              ...catalog.hitDice,
              ["catalog|Paladin|PHB", 10],
            ]),
          },
        ).speed;
      const aura = levelled("Paladin", "PHB", "Oath of Glory", 7);
      expect(aura.computed).toEqual({ walk: 40 });
      expect(aura.terms).toContainEqual({
        label: "Aura of Alacrity: walk 30 to 40",
        value: 10,
        reference: { name: "Aura of Alacrity", source: "TCE" },
      });
      expect(levelled("Paladin", "PHB", "Oath of Glory", 6).computed).toEqual({ walk: 30 });
    });
  });

  describe("saves and checks from class features", () => {
    const levelled = (className: string, count: number) =>
      deriveCharacter(
        {
          ...equipped,
          levels: Array.from({ length: count }, () => ({
            class: { name: className, source: "PHB" },
          })),
        },
        {
          ...catalog,
          hitDice: new Map<string, 6 | 8 | 10 | 12>([
            ...catalog.hitDice,
            [`catalog|${className}|PHB`, 10],
          ]),
        },
      );

    it("adds Aura of Protection to each save total as a term naming it", () => {
      const before = levelled("Paladin", 5).savingThrows.dex.computed;
      const save = levelled("Paladin", 6).savingThrows.dex;
      const aura = save.terms.find(({ label }) => label === "Aura of Protection");
      expect(aura?.value).toBeGreaterThanOrEqual(1);
      expect(save.computed).toBe(before + (aura?.value ?? 0));
    });

    it("lists Hide in Plain Sight as a roll option, leaving the Stealth total alone", () => {
      const at9 = levelled("Ranger", 9);
      const at10 = levelled("Ranger", 10);
      expect(
        at10.rollOptions.computed.filter(({ source }) => source === "Hide in Plain Sight"),
      ).toEqual([
        expect.objectContaining({ source: "Hide in Plain Sight", value: 10, target: "stealth" }),
      ]);
      expect(at10.skills.map(({ modifier }) => modifier.terms)).toEqual(
        at9.skills.map(({ modifier }) => modifier.terms),
      );
    });
  });

  describe("effects of spells cast on the character", () => {
    const running = (effect: string, spell: string, source = "PHB") => ({
      activeEffects: [{ name: effect, spell: { name: spell, source } }],
      hitPointMaximumReduction: null,
      temporaryModifiers: [],
    });
    const unarmored: CharacterDefinition = { ...definition, inventory: [] };
    const derive = (
      who: CharacterDefinition,
      state?: ReturnType<typeof running>,
      table = catalog,
    ) => deriveCharacter(who, table, state);
    const monk: CharacterDefinition = {
      ...unarmored,
      levels: Array.from({ length: 5 }, () => ({ class: { name: "Monk", source: "PHB" } })),
    };
    const monkCatalog = {
      ...catalog,
      hitDice: new Map<string, 6 | 8 | 10 | 12>([...catalog.hitDice, ["catalog|Monk|PHB", 8]]),
    };

    it("adds Shield's +5 to armor class as a term naming it, while it runs", () => {
      const before = derive(equipped).armorClass;
      const after = derive(equipped, running("Shield", "Shield")).armorClass;
      expect(after.computed).toBe(before.computed + 5);
      expect(after.terms).toContainEqual(expect.objectContaining({ label: "Shield", value: 5 }));
    });

    it("sets Mage Armor's base only while no armor is worn", () => {
      expect(derive(unarmored).armorClass.computed).toBe(13);
      const mage = derive(unarmored, running("Mage Armor", "Mage Armor")).armorClass;
      expect(mage.computed).toBe(16);
      expect(mage.terms).toContainEqual(expect.objectContaining({ label: "Mage Armor", value: 3 }));
      expect(derive(equipped, running("Mage Armor", "Mage Armor")).armorClass.computed).toBe(
        derive(equipped).armorClass.computed,
      );
    });

    it("competes with Unarmored Defense rather than adding to it, the better base standing", () => {
      const labels = (state?: ReturnType<typeof running>) =>
        derive(monk, state, monkCatalog).armorClass.terms.map(({ label }) => label);
      expect(derive(monk, undefined, monkCatalog).armorClass.computed).toBe(14);
      const mage = derive(monk, running("Mage Armor", "Mage Armor"), monkCatalog).armorClass;
      expect(mage.computed).toBe(16);
      expect(labels(running("Mage Armor", "Mage Armor"))).toContain("Mage Armor");
      expect(labels(running("Mage Armor", "Mage Armor")).join()).not.toContain("Unarmored Defense");
    });

    it("raises the armor class to Barkskin's minimum, naming it, and by the edition's number", () => {
      const classic = derive(unarmored, running("Barkskin", "Barkskin")).armorClass;
      expect(classic.computed).toBe(16);
      expect(classic.terms).toContainEqual(
        expect.objectContaining({ label: "Barkskin (minimum 16)", value: 3 }),
      );
      expect(derive(unarmored, running("Barkskin", "Barkskin", "XPHB")).armorClass.computed).toBe(
        17,
      );
    });

    it("leaves an armor class above Barkskin's minimum alone", () => {
      expect(derive(equipped, running("Barkskin", "Barkskin")).armorClass.computed).toBe(
        derive(equipped).armorClass.computed,
      );
    });

    it("takes the higher of Mage Armor and Barkskin, never their sum", () => {
      const both = {
        ...running("Mage Armor", "Mage Armor"),
        activeEffects: [
          ...running("Mage Armor", "Mage Armor").activeEffects,
          ...running("Barkskin", "Barkskin", "XPHB").activeEffects,
        ],
      };
      expect(derive(unarmored, both).armorClass.computed).toBe(17);
    });

    it("gives Haste its armor class, doubled speed, advantage on Dexterity saves and extra action", () => {
      const haste = running("Haste", "Haste");
      const hasted = derive(unarmored, haste);
      expect(hasted.armorClass.computed).toBe(15);
      expect(hasted.speed.computed.walk).toBe(60);
      expect(hasted.speed.terms).toContainEqual(
        expect.objectContaining({ label: "Haste: walk 30 to 60", value: 30 }),
      );
      expect(hasted.rollEffects.computed).toContainEqual({
        source: "Haste",
        mode: "advantage",
        roll: "save",
        target: "dex",
      });
      expect(hasted.turn.grantedActions).toEqual([
        {
          feature: "Haste",
          only: ["Attack (one weapon attack only)", "Dash", "Disengage", "Hide", "Use an Object"],
        },
      ]);
      expect(derive(unarmored).turn.grantedActions).toEqual([]);
    });

    it("gives Haste and Longstrider the same speed whichever began first", () => {
      const effects = (...names: string[]) => ({
        ...running("Haste", "Haste"),
        activeEffects: names.map((name) => ({
          name,
          spell: { name, source: "PHB" },
        })),
      });
      const speed = (...names: string[]) =>
        derive(unarmored, effects(...names)).speed.computed.walk;
      expect(speed("Haste", "Longstrider")).toBe(80);
      expect(speed("Longstrider", "Haste")).toBe(80);
    });

    it("lifts Haste's limit on the extra action where the table plays it so", () => {
      const lenient = { ...unarmored, houseRules: { hasteAnyAction: true } };
      expect(derive(lenient, running("Haste", "Haste")).turn.grantedActions).toEqual([
        { feature: "Haste", only: null },
      ]);
    });

    it("offers Bless's die on attack rolls and saving throws", () => {
      const options = derive(unarmored, running("Bless", "Bless")).rollOptions.computed;
      expect(options).toContainEqual({
        source: "Bless",
        dice: "1d4",
        roll: "save",
        condition: "any saving throw",
      });
    });

    it("offers Gift of Alacrity's die on initiative", () => {
      const options = derive(unarmored, running("Gift of Alacrity", "Gift of Alacrity", "EGW"))
        .rollOptions.computed;
      expect(options).toContainEqual({
        source: "Gift of Alacrity",
        dice: "1d8",
        roll: "initiative",
        condition: "every initiative roll",
      });
    });

    it("moves the size a category, naming the spell, and the capacity with it", () => {
      const before = derive(unarmored);
      const large = derive(unarmored, running("Enlarge/Reduce (Enlarge)", "Enlarge/Reduce"));
      expect(large.size.computed).toBe("large");
      expect(large.size.terms).toContainEqual(
        expect.objectContaining({ label: "Enlarge/Reduce (Enlarge)", value: 1 }),
      );
      expect(large.carryingCapacity.computed).toBeGreaterThan(before.carryingCapacity.computed);
      expect(
        derive(unarmored, running("Enlarge/Reduce (Reduce)", "Enlarge/Reduce")).size.computed,
      ).toBe("small");
    });

    it("grants the resistance of the type chosen, naming the effect", () => {
      const { resistances } = derive(
        unarmored,
        running("Protection from Energy (fire)", "Protection from Energy"),
      ).defenses.computed;
      expect(resistances).toEqual([{ name: "fire", from: ["Protection from Energy (fire)"] }]);
    });

    it("lists a running effect with its rounds, so an encounter can end it", () => {
      expect(derive(unarmored, running("Haste", "Haste")).startableFeatures).toEqual([
        expect.objectContaining({ name: "Haste", source: "PHB", rounds: 10, endsOn: [] }),
      ]);
    });

    it("ignores an effect no recorded spell has", () => {
      const stale = running("Wild Growth", "Wild Growth");
      expect(derive(unarmored, stale).armorClass.computed).toBe(13);
    });
  });

  describe("defenses from class features", () => {
    const rageState = {
      activeEffects: [{ name: "Rage" }],
      hitPointMaximumReduction: null,
      temporaryModifiers: [],
    };
    const levelled = (
      className: string,
      subclass: { name: string; source: string } | undefined,
      count: number,
      extra: Partial<CharacterDefinition> = {},
      state?: Parameters<typeof deriveCharacter>[2],
    ) =>
      deriveCharacter(
        {
          ...equipped,
          levels: Array.from({ length: count }, () => ({
            class: { name: className, source: "PHB" },
            ...(subclass && { subclass }),
          })),
          ...extra,
        },
        {
          ...catalog,
          hitDice: new Map<string, 6 | 8 | 10 | 12>([
            ...catalog.hitDice,
            [`catalog|${className}|PHB`, 8],
          ]),
        },
        state,
      ).defenses.computed;

    it("resists all but force damage, citing Empty Body, only while it runs", () => {
      const emptyBody = { ...rageState, activeEffects: [{ name: "Empty Body" }] };
      const running = levelled("Monk", undefined, 18, {}, emptyBody).resistances;
      expect(running.map(({ name }) => name)).not.toContain("force");
      expect(running).toContainEqual({ name: "psychic", from: ["Empty Body"] });
      expect(levelled("Monk", undefined, 18).resistances).toEqual([]);
    });

    it("grants Purity of Body's poison and disease immunity at Monk level 10, naming it", () => {
      const at10 = levelled("Monk", undefined, 10);
      expect(at10.damageImmunities).toEqual([{ name: "poison", from: ["Purity of Body"] }]);
      expect(at10.conditionImmunities).toEqual([
        { name: "disease", from: ["Purity of Body"] },
        { name: "poisoned", from: ["Purity of Body"] },
      ]);
      expect(levelled("Monk", undefined, 9).damageImmunities).toEqual([]);
    });

    it("grants Heart of the Storm and Inured to Undeath their resistances at their levels", () => {
      const storm = { name: "Storm Sorcery", source: "XGE" };
      expect(levelled("Sorcerer", storm, 6).resistances).toEqual([
        { name: "lightning", from: ["Heart of the Storm"] },
        { name: "thunder", from: ["Heart of the Storm"] },
      ]);
      expect(levelled("Sorcerer", storm, 5).resistances).toEqual([]);
      const necromancy = { name: "School of Necromancy", source: "PHB" };
      expect(levelled("Wizard", necromancy, 10).resistances).toEqual([
        { name: "necrotic", from: ["Inured to Undeath"] },
      ]);
      expect(levelled("Wizard", necromancy, 9).resistances).toEqual([]);
    });

    it("keeps Inured to Undeath's hit point maximum whole under a held reduction, naming it", () => {
      const necromancy = { name: "School of Necromancy", source: "PHB" };
      const reduced = {
        activeEffects: [],
        hitPointMaximumReduction: { amount: 5, clearsOnLongRest: true },
        temporaryModifiers: [],
      };
      const wizard = (count: number, state: Parameters<typeof deriveCharacter>[2]) =>
        deriveCharacter(
          {
            ...equipped,
            levels: Array.from({ length: count }, () => ({
              class: { name: "Wizard", source: "PHB" },
              subclass: necromancy,
            })),
          },
          { ...catalog, hitDice: new Map([...catalog.hitDice, ["catalog|Wizard|PHB", 6]]) },
          state,
        );
      const whole = (count: number) =>
        wizard(count, { ...reduced, hitPointMaximumReduction: null }).hitPointMaximum;
      expect(wizard(10, reduced).hitPointMaximum).toEqual(whole(10));
      expect(wizard(10, reduced).hitPointMaximumKeptBy).toBe("Inured to Undeath");
      expect(wizard(9, reduced).hitPointMaximum.computed).toBe(whole(9).computed - 5);
      expect(wizard(9, reduced).hitPointMaximumKeptBy).toBeNull();
    });

    it("resists the damage traps deal with Dungeon Delver, naming it", () => {
      const delver = { feats: [{ ref: { name: "Dungeon Delver", source: "PHB" } }] };
      expect(levelled("Fighter", undefined, 1, delver).resistances).toEqual([
        { name: "trap", from: ["Dungeon Delver"] },
      ]);
    });

    it("resists all but psychic damage for the Bear totem, and Dashes as a bonus action for the Eagle, only while raging", () => {
      const totem = { name: "Path of the Totem Warrior", source: "PHB" };
      const spirit = {
        name: "Totem Spirit",
        source: "PHB",
        className: "Barbarian",
        classSource: "PHB",
        subclass: { shortName: "Totem Warrior", source: "PHB" },
        level: 3,
      };
      const bear = {
        featureChoices: [{ feature: spirit, options: [{ name: "Bear", source: "PHB" }] }],
      };
      const eagle = {
        featureChoices: [{ feature: spirit, options: [{ name: "Eagle", source: "PHB" }] }],
      };
      const names = (defenses: ReturnType<typeof levelled>) =>
        defenses.resistances.map(({ name }) => name);
      const raging = names(levelled("Barbarian", totem, 3, bear, rageState));
      expect(raging).toHaveLength(12);
      expect(raging).not.toContain("psychic");
      expect(
        levelled("Barbarian", totem, 3, bear, rageState).resistances.find(
          ({ name }) => name === "slashing",
        )?.from,
      ).toEqual(["Rage", "Bear"]);
      expect(levelled("Barbarian", totem, 3, bear).resistances).toEqual([]);
      expect(names(levelled("Barbarian", totem, 3, eagle, rageState))).toHaveLength(3);
      expect(names(levelled("Barbarian", totem, 2, bear, rageState))).toHaveLength(3);
      const dash = (state?: Parameters<typeof deriveCharacter>[2]) =>
        deriveCharacter(
          {
            ...equipped,
            levels: Array.from({ length: 3 }, () => ({
              class: { name: "Barbarian", source: "PHB" },
              subclass: totem,
            })),
            ...eagle,
          },
          {
            ...catalog,
            hitDice: new Map<string, 6 | 8 | 10 | 12>([["catalog|Barbarian|PHB", 12]]),
          },
          state,
        ).turn.bonusActions;
      expect(dash(rageState)).toEqual([{ action: "Dash", features: ["Eagle"] }]);
      expect(dash()).toEqual([]);
    });
  });

  describe("class resources", () => {
    const BARBARIAN = { name: "Barbarian", source: "PHB" };
    const barbarian: CharacterDefinition = { ...definition, levels: [{ class: BARBARIAN }] };
    const pool = { class: BARBARIAN, key: "rages", maximum: null };

    it("lists the class table's pools, and names an override by class and key", () => {
      const key = `${overrideKey("classResources", pool, barbarian)}.maximum`;
      const block = deriveCharacter(
        { ...barbarian, overrides: { [key]: 4 } },
        {
          ...catalog,
          hitDice: new Map([[entryKey(BARBARIAN), 12 as const]]),
          classResources: new Map([[entryKey(BARBARIAN), [{ key: "rages", value: "2" }]]]),
        },
      );
      expect(block.classResources).toEqual([
        { class: BARBARIAN, key: "rages", maximum: { computed: 2, manual: 4, terms: [] } },
      ]);
    });

    it("adds an item's resource bonus only while it is equipped, and attuned where it must be", () => {
      const BELT = { name: "Belt of Rage", source: "HB" };
      const withBelt = (flags: { equipped: boolean; attuned: boolean }) =>
        deriveCharacter(
          { ...barbarian, inventory: [{ ref: BELT, quantity: 1, carried: true, ...flags }] },
          {
            ...catalog,
            hitDice: new Map([[entryKey(BARBARIAN), 12 as const]]),
            weights: new Map([...catalog.weights, [entryKey(BELT), 0]]),
            classResources: new Map([[entryKey(BARBARIAN), [{ key: "rages", value: "2" }]]]),
            itemBonuses: new Map<string, ItemBonusTrait>([
              [
                entryKey(BELT),
                {
                  name: BELT.name,
                  requiresAttunement: true,
                  ac: 0,
                  save: 0,
                  concentration: 0,
                  spellAttack: 0,
                  spellSaveDc: 0,
                  spellDamage: 0,
                  ...noEffects,
                  resourceBonus: { resource: "Rages", amount: 1, class: "Barbarian" },
                },
              ],
            ]),
          },
        ).classResources[0]?.maximum?.computed;
      expect(withBelt({ equipped: true, attuned: true })).toBe(3);
      expect(withBelt({ equipped: true, attuned: false })).toBe(2);
      expect(withBelt({ equipped: false, attuned: true })).toBe(2);
    });
  });

  describe("save DCs from class features", () => {
    const MONK = { name: "Monk", source: "PHB" };
    const CLERIC = { name: "Cleric", source: "PHB" };
    const levelled = (ref: { name: string; source: string }, count: number) => ({
      ...equipped,
      edition: "classic" as const,
      levels: Array.from({ length: count }, () => ({ class: ref })),
    });
    const catalogOf = (...refs: { name: string; source: string }[]) => ({
      ...catalog,
      hitDice: new Map(refs.map((ref) => [entryKey(ref), 8 as const])),
      spellcastingAbilities: new Map([[entryKey(CLERIC), "wis" as const]]),
    });
    const dcOf = (block: CharacterDerived, name: string) =>
      block.featureDcs.find(({ feature }) => feature.name === name);

    it("adds the proficiency bonus and Wisdom to 8 for the Ki DC, with its terms", () => {
      const ki = dcOf(deriveCharacter(levelled(MONK, 5), catalogOf(MONK)), "Ki");
      expect(ki?.label).toBe("Ki");
      expect(ki?.saveDc.computed).toBe(12);
      expect(ki?.saveDc.terms.map(({ label, value }) => [label, value])).toEqual([
        ["Base", 8],
        ["Wisdom", 1],
        ["Proficiency", 3],
      ]);
    });

    it("gives Channel Divinity the cleric's spell save DC, and lets an override replace it", () => {
      const cleric = levelled(CLERIC, 5);
      const block = deriveCharacter(cleric, catalogOf(CLERIC));
      expect(dcOf(block, "Channel Divinity")?.saveDc.computed).toBe(
        block.spellcasting[0]?.saveDc.computed,
      );
      const entry = dcOf(block, "Channel Divinity");
      if (!entry) throw new Error("Channel Divinity sets no DC");
      const key = `${overrideKey("featureDcs", entry, cleric)}.saveDc`;
      expect(key).toBe("featureDcs.Channel Divinity|PHB.saveDc");
      const typed = deriveCharacter({ ...cleric, overrides: { [key]: 18 } }, catalogOf(CLERIC));
      expect(dcOf(typed, "Channel Divinity")?.saveDc).toMatchObject({
        computed: entry.saveDc.computed,
        manual: 18,
      });
    });
  });

  describe("companions", () => {
    it("gives the Wildfire Spirit the druid's spell attack bonus and hit points from druid level", () => {
      const DRUID = { name: "Druid", source: "PHB" };
      const block = deriveCharacter(
        {
          ...equipped,
          edition: "classic",
          levels: [
            { class: DRUID, subclass: { name: "Circle of Wildfire", source: "TCE" } },
            { class: DRUID },
          ],
        },
        {
          ...catalog,
          hitDice: new Map([[entryKey(DRUID), 8 as const]]),
          spellcastingAbilities: new Map([[entryKey(DRUID), "wis" as const]]),
        },
      );
      const [spirit] = block.companions;
      expect(spirit?.attackBonus).toEqual(block.spellcasting[0]?.attackBonus);
      expect(spirit?.attackBonus?.computed).toBeGreaterThan(0);
      expect(spirit?.creatures[0]?.hitPoints.computed).toBe(15);
    });
  });

  describe("spell slots", () => {
    const WIZARD = { name: "Wizard", source: "PHB" };
    const SORCERER = { name: "Sorcerer", source: "PHB" };
    const CLERIC = { name: "Cleric", source: "PHB" };
    const PALADIN = { name: "Paladin", source: "PHB" };
    const FIGHTER = { name: "Fighter", source: "PHB" };

    const caster = (...levels: { name: string; source: string }[]): CharacterDefinition => ({
      ...definition,
      levels: levels.map((ref) => ({ class: ref })),
    });
    const of = (count: number, ref: { name: string; source: string }) =>
      Array.from({ length: count }, () => ref);

    /** Each class's own table row at the level the test takes it to, as `content.db` holds it. */
    const tables = (entries: [EntryRef, CasterTable][]) => ({
      ...catalog,
      hitDice: new Map(entries.map(([ref]) => [entryKey(ref), 8 as const])),
      spellcastingAbilities: new Map(entries.map(([ref]) => [entryKey(ref), "int" as const])),
      casterTables: new Map(entries.map(([ref, table]) => [entryKey(ref), table])),
    });
    const totals = (block: CharacterDerived) =>
      block.spellSlots.map((slot) => [slot.level, slot.total.computed]);

    it("names a slot override by its slot level, the key overrideKey builds", () => {
      const key = `${overrideKey("spellSlots", { level: 1, total: { computed: 2, manual: null, terms: [] } }, caster(WIZARD))}.total`;
      expect(key).toBe("spellSlots.1.total");
      const block = deriveCharacter(
        { ...caster(WIZARD), overrides: { [key]: 4 } },
        tables([[WIZARD, { progression: "full", slots: [{ level: 1, total: 2 }] }]]),
      );
      expect(block.spellSlots).toEqual([
        { level: 1, total: { computed: 2, manual: 4, terms: [] } },
      ]);
    });

    it("counts pact slots apart from the rest", () => {
      expect(derived.pactSlots).toEqual({
        level: 2,
        total: { computed: 2, manual: null, terms: [] },
      });
      expect(derived.spellSlots).toEqual([]);
    });

    it("reads a lone caster's own table, which the multiclass table would get wrong", () => {
      const paladin = tables([
        [
          PALADIN,
          {
            progression: "1/2",
            slots: [
              { level: 1, total: 4 },
              { level: 2, total: 2 },
            ],
          },
        ],
      ]);
      expect(totals(deriveCharacter(caster(...of(5, PALADIN)), paladin))).toEqual([
        [1, 4],
        [2, 2],
      ]);
    });

    it("reads the multiclass table at the combined caster level for two casters", () => {
      const block = deriveCharacter(
        caster(...of(3, WIZARD), ...of(2, CLERIC), ...of(3, FIGHTER)),
        tables([
          [WIZARD, { progression: "full", slots: [{ level: 1, total: 4 }] }],
          [CLERIC, { progression: "full", slots: [{ level: 1, total: 3 }] }],
          [FIGHTER, { progression: "1/3", slots: [{ level: 1, total: 2 }] }],
        ]),
      );
      expect(totals(block)).toEqual([
        [1, 4],
        [2, 3],
        [3, 3],
      ]);
    });

    it("leaves out a class that has a table but does not cast yet", () => {
      const catalogWith = tables([
        [WIZARD, { progression: "full", slots: [{ level: 1, total: 2 }] }],
        [PALADIN, { progression: "1/2", slots: [] }],
      ]);
      catalogWith.spellcastingAbilities.delete(entryKey(PALADIN));
      expect(totals(deriveCharacter(caster(WIZARD, PALADIN), catalogWith))).toEqual([[1, 2]]);
    });

    it("gives a character with no casting class no slots at all", () => {
      const block = deriveCharacter(caster(FIGHTER), {
        ...tables([]),
        hitDice: new Map([[entryKey(FIGHTER), 10 as const]]),
      });
      expect(block.spellSlots).toEqual([]);
      expect(block.pactSlots).toBeNull();
      expect(block.spellcasting).toEqual([]);
    });

    it("counts a classic prepared list from the class's own level and modifier", () => {
      const block = deriveCharacter(
        caster(...of(5, PALADIN), ...of(3, CLERIC)),
        tables([
          [PALADIN, { progression: "1/2", slots: [], preparation: { rule: "half-level" } }],
          [CLERIC, { progression: "full", slots: [], preparation: { rule: "level" } }],
        ]),
      );
      // int 10 is a +0 modifier, the ability `tables` gives every class.
      expect(block.spellcasting.map((entry) => entry.preparedSpells?.computed)).toEqual([2, 3]);
    });

    it("gives a class that knows its spells no prepared count", () => {
      const block = deriveCharacter(
        caster(SORCERER),
        tables([[SORCERER, { progression: "full", slots: [{ level: 1, total: 2 }] }]]),
      );
      expect(block.spellcasting[0]).not.toHaveProperty("preparedSpells");
    });
  });

  describe("feat bonuses stated only in prose", () => {
    const withFeats = (...refs: EntryRef[]) =>
      deriveCharacter(
        { ...equipped, feats: [...equipped.feats, ...refs.map((ref) => ({ ref }))] },
        catalog,
      );
    const ALERT_2014 = { name: "Alert", source: "PHB" };
    const ALERT_2024 = { name: "Alert", source: "XPHB" };
    const TOUGH = { name: "Tough", source: "XPHB" };

    it("adds 5 initiative for the 2014 Alert and the proficiency bonus for the 2024 one", () => {
      expect(derived.initiative.computed).toBe(3);
      expect(withFeats(ALERT_2014).initiative.computed).toBe(8);
      expect(withFeats(ALERT_2024).initiative.terms).toContainEqual({
        label: "Alert",
        value: 3,
        reference: ALERT_2024,
      });
      expect(withFeats(ALERT_2024).initiative.computed).toBe(6);
    });

    it("adds 2 hit points per character level for Tough, and follows a level-up", () => {
      expect(withFeats(TOUGH).hitPointMaximum.computed).toBe(derived.hitPointMaximum.computed + 10);
      const fighter = { name: "Fighter", source: "XPHB" };
      const leveled = deriveCharacter(
        {
          ...equipped,
          levels: [...equipped.levels, { class: fighter }],
          feats: [...equipped.feats, { ref: TOUGH }],
        },
        { ...catalog, hitDice: new Map([...hitDice, [entryKey(fighter), 10 as const]]) },
      );
      expect(leveled.hitPointMaximum.terms).toContainEqual({
        label: "Tough",
        value: 12,
        reference: TOUGH,
      });
    });

    it("adds 10 feet of walking speed for Mobile and for Speedy", () => {
      expect(withFeats({ name: "Mobile", source: "PHB" }).speed.computed).toEqual({ walk: 40 });
      expect(withFeats({ name: "Speedy", source: "XPHB" }).speed.computed).toEqual({ walk: 40 });
    });

    describe("a Monk's Unarmored Movement", () => {
      const monkOf = (count: number, source: string, inventory = definition.inventory) =>
        deriveCharacter(
          {
            ...definition,
            inventory,
            levels: Array.from({ length: count }, () => ({ class: { name: "Monk", source } })),
          },
          {
            ...catalog,
            hitDice: new Map([
              ...catalog.hitDice,
              [entryKey({ name: "Monk", source: "PHB" }), 8 as const],
              [entryKey({ name: "Monk", source: "XPHB" }), 8 as const],
            ]),
          },
        );

      it.each(["PHB", "XPHB"])("adds 10 feet at level 2 and grows at level 6 (%s)", (source) => {
        expect(monkOf(1, source).speed.computed).toEqual({ walk: 30 });
        const level2 = monkOf(2, source).speed;
        expect(level2.computed).toEqual({ walk: 40 });
        expect(level2.terms).toEqual([{ label: "Unarmored Movement", value: 10 }]);
        expect(monkOf(6, source).speed.computed).toEqual({ walk: 45 });
      });

      it("adds nothing while wearing armor or carrying a shield", () => {
        const wear = (ref: EntryRef) => [
          ...definition.inventory,
          { ref, quantity: 1, carried: true, equipped: true, attuned: false },
        ];
        expect(monkOf(2, "XPHB", wear(STUDDED_LEATHER)).speed.computed).toEqual({ walk: 30 });
        expect(monkOf(2, "XPHB", wear(SHIELD)).speed.computed).toEqual({ walk: 30 });
      });
    });

    it("counts a feat listed twice once, and ignores a homebrew feat", () => {
      expect(withFeats(ALERT_2014, ALERT_2014).initiative.computed).toBe(8);
      expect(withFeats({ homebrewId: "hb_alert" }).initiative.computed).toBe(3);
    });

    it("adds a Swashbuckler's Charisma modifier to initiative from level 3", () => {
      const swashbuckler = (count: number) =>
        deriveCharacter(
          {
            ...equipped,
            levels: Array.from({ length: count }, (_, index) => ({
              class: ROGUE,
              ...(index === 2 ? { subclass: { name: "Swashbuckler", source: "XGE" } } : {}),
            })),
          },
          catalog,
        );
      expect(swashbuckler(3).initiative.terms).toContainEqual({
        label: "Rakish Audacity (Charisma)",
        value: 3,
        reference: { name: "Rakish Audacity", source: "XGE" },
      });
      expect(swashbuckler(3).initiative.computed).toBe(6);
      expect(swashbuckler(2).initiative.computed).toBe(3);
    });

    it("yields to a manual override of each stat", () => {
      const block = deriveCharacter(
        {
          ...equipped,
          feats: [{ ref: ALERT_2014 }, { ref: TOUGH }, { ref: { name: "Mobile", source: "PHB" } }],
          overrides: { initiative: 1, hitPointMaximum: 20, speed: { walk: 25 } },
        },
        catalog,
      );
      expect(derivedValue(block.initiative)).toBe(1);
      expect(derivedValue(block.hitPointMaximum)).toBe(20);
      expect(derivedValue(block.speed)).toEqual({ walk: 25 });
    });
  });

  describe("what feats grant through their fields", () => {
    const none = noFeatGrants;
    const ARMORED = { name: "Moderately Armored", source: "PHB" };
    const RESILIENT = { name: "Resilient", source: "XPHB" };
    const EXPERT = { name: "Skill Expert", source: "XPHB" };
    const ANATOMY = { name: "Aberrant Anatomy", source: "RHW" };
    const INFERNAL = { name: "Infernal Constitution", source: "XPHB" };
    const BOON = { name: "Boon of Energy Resistance", source: "XPHB" };
    const traits: [EntryRef, FeatGrantTrait][] = [
      [ARMORED, { ...none, name: ARMORED.name, armor: ["medium", "shield"] }],
      [
        RESILIENT,
        {
          ...none,
          name: RESILIENT.name,
          offers: [{ fields: ["savingThrows"], count: 1, from: ["con", "dex"] }],
        },
      ],
      [
        EXPERT,
        {
          ...none,
          name: EXPERT.name,
          tools: ["cook's utensils"],
          languages: ["sylvan"],
          offers: [
            { fields: ["skills"], count: 1, from: null },
            { fields: ["expertise"], count: 1, from: null },
          ],
        },
      ],
      [ANATOMY, { ...none, name: ANATOMY.name, skills: ["perception"], expertise: ["perception"] }],
      [INFERNAL, { ...none, name: INFERNAL.name, resist: ["cold"], conditionImmune: ["poisoned"] }],
      [
        BOON,
        {
          ...none,
          name: BOON.name,
          offers: [{ fields: ["resist"], count: 2, from: ["acid", "cold", "fire"] }],
        },
      ],
    ];
    const featCatalog = {
      ...catalog,
      featGrants: new Map(traits.map(([ref, trait]) => [entryKey(ref), trait])),
    };
    type Feat = CharacterDefinition["feats"][number];
    const withFeats = (feats: Feat[], base: CharacterDefinition = equipped) =>
      deriveCharacter({ ...base, feats }, featCatalog);

    it("adds a feat's armor to what the gear is checked against, until the feat goes", () => {
      const HIDE = { name: "Hide Armor", source: "XPHB" };
      const hidebound = {
        ...featCatalog,
        weights: new Map([...catalog.weights, [entryKey(HIDE), 12]]),
        armor: new Map<string, ArmorTrait>([
          ...catalog.armor,
          [entryKey(HIDE), { name: HIDE.name, category: "medium" as const, armorClass: 12 }],
        ]),
      };
      const worn = {
        ...equipped,
        inventory: [
          ...equipped.inventory,
          { ref: HIDE, quantity: 1, carried: true, equipped: false, attuned: false },
        ],
      };
      const armored = deriveCharacter({ ...worn, feats: [{ ref: ARMORED }] }, hidebound);
      expect(armored.unproficientItems).toEqual([]);
      expect(armored.featGrants.computed.armor).toEqual([
        { name: "medium", from: [ARMORED.name] },
        { name: "shield", from: [ARMORED.name] },
      ]);
      expect(deriveCharacter(worn, hidebound).unproficientItems).toEqual([
        { entry: 4, requires: "Medium armor" },
      ]);
    });

    it("adds the saving throw picked from those the feat offers, and nothing else", () => {
      const picked = (savingThrows: ("con" | "str")[]) =>
        withFeats([{ ref: RESILIENT, picks: { savingThrows } }]);
      expect(picked(["con"]).savingThrows.con.computed).toBe(derived.savingThrows.con.computed + 3);
      expect(picked(["con"]).featGrants.computed.savingThrows).toEqual([
        { name: "con", from: [RESILIENT.name] },
      ]);
      expect(picked(["str"]).savingThrows.str.computed).toBe(derived.savingThrows.str.computed);
      expect(withFeats([{ ref: RESILIENT }]).featGrants.computed.savingThrows).toEqual([]);
    });

    it("grants a picked skill, and expertise only in a skill already proficient", () => {
      const perception = (block: CharacterDerived) =>
        block.skills.find((skill) => skill.ref.name === "Perception")?.modifier.computed;
      const expert = withFeats([
        { ref: EXPERT, picks: { skills: ["perception"], expertise: ["deception"] } },
      ]);
      expect(perception(expert)).toBe(4);
      expect(expert.featGrants.computed.skills).toEqual([
        { ref: PERCEPTION, level: "proficient", from: [EXPERT.name] },
        { ref: DECEPTION, level: "expertise", from: [EXPERT.name] },
      ]);
      expect(expert.featGrants.computed.tools).toEqual([
        { name: "cook's utensils", from: [EXPERT.name] },
      ]);
      expect(expert.featGrants.computed.languages).toEqual([
        { name: "sylvan", from: [EXPERT.name] },
      ]);
      const unproficient = withFeats([{ ref: EXPERT, picks: { expertise: ["perception"] } }]);
      expect(perception(unproficient)).toBe(1);
      expect(unproficient.featGrants.computed.skills).toEqual([]);
    });

    it("grants expertise in a skill the feat also grants only where something else gave it first", () => {
      const perception = (block: CharacterDerived) =>
        block.featGrants.computed.skills.find((skill) => skill.ref.name === "Perception")?.level;
      expect(perception(withFeats([{ ref: ANATOMY }]))).toBe("proficient");
      const trained: CharacterDefinition = {
        ...equipped,
        proficiencies: {
          ...equipped.proficiencies,
          skills: [{ ref: PERCEPTION, level: "proficient" }],
        },
      };
      expect(perception(withFeats([{ ref: ANATOMY }], trained))).toBe("expertise");
    });

    it("counts expertise stepped up from a feat's proficiency only while the feat grants it", () => {
      const perception = (block: CharacterDerived) =>
        block.skills.find((skill) => skill.ref.name === "Perception")?.modifier.computed;
      const holding = (skill: CharacterDefinition["proficiencies"]["skills"][number]) => ({
        ...equipped,
        proficiencies: { ...equipped.proficiencies, skills: [skill] },
      });
      const overGrant = holding({ ref: PERCEPTION, level: "expertise", onGrant: true });
      const feat = [{ ref: EXPERT, picks: { skills: ["perception"] } }];
      expect(perception(withFeats(feat, overGrant))).toBe(7);
      expect(perception(withFeats([], overGrant))).toBe(1);
      expect(perception(withFeats([], holding({ ref: PERCEPTION, level: "expertise" })))).toBe(7);
    });

    it("cites each feat for the defenses it grants and the resistances picked, up to its count", () => {
      const block = withFeats([
        { ref: INFERNAL },
        { ref: BOON, picks: { resist: ["cold", "lightning", "acid", "fire"] } },
      ]);
      expect(block.defenses.computed.resistances).toEqual([
        { name: "cold", from: [INFERNAL.name, BOON.name] },
        { name: "acid", from: [BOON.name] },
      ]);
      expect(block.defenses.computed.conditionImmunities).toEqual([
        { name: "poisoned", from: [INFERNAL.name] },
      ]);
    });

    it("raises scores by what a feat taken outside an improvement placed", () => {
      const block = withFeats([
        {
          ref: RESILIENT,
          picks: { savingThrows: ["con"], ability: [{ ability: "con", amount: 1 }] },
        },
      ]);
      expect(block.abilityScores.con.terms).toContainEqual({ label: RESILIENT.name, value: 1 });
      expect(block.abilityScores.con.computed).toBe(derived.abilityScores.con.computed + 1);
      expect(
        characterDefinitionSchema.safeParse({
          ...equipped,
          feats: [
            { ref: RESILIENT, level: 4, picks: { ability: [{ ability: "con", amount: 1 }] } },
          ],
        }).success,
      ).toBe(false);
    });
  });

  describe("a rage", () => {
    const BARBARIAN = { name: "Barbarian", source: "XPHB" };
    const GREATAXE = { name: "Greataxe", source: "XPHB" };
    const SHORTBOW = { name: "Shortbow", source: "XPHB" };
    const RAPIER = { name: "Rapier", source: "XPHB" };
    const PLATE = { name: "Plate Armor", source: "XPHB" };
    const weapon = (name: string, kind: "melee" | "ranged", properties: string[]): WeaponTrait => ({
      kind,
      properties,
      damage: "1d8",
      name,
      category: "martial",
      damageType: "slashing",
      bonus: noBonus,
    });
    const rageCatalog = {
      ...catalog,
      hitDice: new Map([...hitDice, [entryKey(BARBARIAN), 12 as HitDie]]),
      classResources: new Map([[entryKey(BARBARIAN), [{ key: "rage_damage", value: "+3" }]]]),
      skills: [{ ref: { name: "Athletics", source: "XPHB" }, ability: "str" as const }],
      weights: new Map<string, number | null>(
        [GREATAXE, SHORTBOW, RAPIER, PLATE].map((ref) => [entryKey(ref), 1]),
      ),
      weapons: new Map<string, WeaponTrait>([
        [entryKey(GREATAXE), weapon("Greataxe", "melee", [])],
        [entryKey(SHORTBOW), weapon("Shortbow", "ranged", ["A|XPHB", "2H|XPHB"])],
        [entryKey(RAPIER), weapon("Rapier", "melee", ["F|XPHB"])],
      ]),
      armor: new Map<string, ArmorTrait>([
        [entryKey(PLATE), { name: PLATE.name, category: "heavy" as const, armorClass: 18 }],
      ]),
    };
    const carried = (ref: EntryRef, equipped = false) => ({
      ref,
      quantity: 1,
      carried: true,
      equipped,
      attuned: false,
    });
    const barbarian = (
      levels: number,
      edition: "classic" | "one",
      extra: Partial<CharacterDefinition> = {},
    ): CharacterDefinition => ({
      ...definition,
      edition,
      levels: Array.from({ length: levels }, () => ({ class: BARBARIAN })),
      abilityScores: { ...definition.abilityScores, str: 16, dex: 10 },
      inventory: [carried(GREATAXE), carried(SHORTBOW), carried(RAPIER)],
      ...extra,
    });
    const raging = {
      activeEffects: [{ name: "Rage" }],
      hitPointMaximumReduction: null,
      temporaryModifiers: [],
    };
    const calm = { activeEffects: [], hitPointMaximumReduction: null, temporaryModifiers: [] };
    const damageOf = (block: CharacterDerived, entry: number) =>
      block.attacks.find((attack) => attack.entry === entry)?.damage?.modifier;

    it("resists bludgeoning, piercing and slashing, citing Rage", () => {
      const block = deriveCharacter(barbarian(5, "one"), rageCatalog, raging);
      expect(block.defenses.computed.resistances).toEqual([
        { name: "bludgeoning", from: ["Rage"] },
        { name: "piercing", from: ["Rage"] },
        { name: "slashing", from: ["Rage"] },
      ]);
      expect(
        deriveCharacter(barbarian(5, "one"), rageCatalog, calm).defenses.computed.resistances,
      ).toEqual([]);
    });

    const rageEffects = (block: CharacterDerived) =>
      block.rollEffects.computed.filter(({ source }) => source === "Rage");

    it("gives advantage on Strength checks and saves, citing Rage", () => {
      expect(rageEffects(deriveCharacter(barbarian(5, "one"), rageCatalog, raging))).toEqual([
        { source: "Rage", mode: "advantage", roll: "check", target: "str" },
        { source: "Rage", mode: "advantage", roll: "save", target: "str" },
      ]);
      expect(rageEffects(deriveCharacter(barbarian(5, "one"), rageCatalog, calm))).toEqual([]);
    });

    it("adds the class table's Rage Damage cell as a Rage term, and nothing while calm", () => {
      const modifier = damageOf(deriveCharacter(barbarian(5, "one"), rageCatalog, raging), 0);
      expect(modifier?.computed).toBe(6);
      expect(modifier?.terms).toEqual([
        { label: "Strength", value: 3 },
        { label: "Rage", value: 3 },
      ]);
      expect(damageOf(deriveCharacter(barbarian(5, "one"), rageCatalog, calm), 0)?.computed).toBe(
        3,
      );
    });

    it("adds Rage to the unarmed strike's damage while raging, and takes a positive Strength", () => {
      const strike = (state: typeof raging) =>
        deriveCharacter(barbarian(5, "one"), rageCatalog, state).unarmedStrike;
      expect(strike(raging).damage.modifier.terms).toEqual([
        { label: "Strength", value: 3 },
        { label: "Rage", value: 3 },
      ]);
      expect(strike(raging).damage.modifier.computed).toBe(6);
      expect(strike(calm).damage.modifier.computed).toBe(3);
      expect(strike(calm).attackBonus.terms.map((term) => [term.label, term.value])).toEqual([
        ["Strength", 3],
        ["Proficiency", 3],
      ]);
    });

    it("applies in 2014 to a melee Strength attack, and never to a Dexterity one", () => {
      const classic = deriveCharacter(barbarian(5, "classic"), rageCatalog, raging);
      expect(damageOf(classic, 0)?.terms.map((term) => term.label)).toContain("Rage");
      expect(damageOf(classic, 1)?.terms.map((term) => term.label)).toEqual(["Dexterity"]);
      const nimble = barbarian(5, "one", {
        abilityScores: { ...definition.abilityScores, str: 10, dex: 18 },
      });
      const finesse = deriveCharacter(nimble, rageCatalog, raging);
      expect(damageOf(finesse, 2)?.terms.map((term) => term.label)).toEqual(["Dexterity"]);
    });

    it.each(["one", "classic"] as const)(
      "%s: shows no benefit while heavy armor is worn",
      (edition) => {
        const plated = barbarian(5, edition, {
          proficiencies: { ...definition.proficiencies, armor: ["Heavy"] },
        });
        const worn = {
          ...plated,
          inventory: [...plated.inventory, carried(PLATE, true)],
        };
        const block = deriveCharacter(worn, rageCatalog, raging);
        expect(block.defenses.computed.resistances).toEqual([]);
        expect(rageEffects(block)).toEqual([]);
        expect(damageOf(block, 0)?.terms.map((term) => term.label)).toEqual(["Strength"]);
      },
    );

    it("keeps a manual override over the damage modifier and the Rage term beside it", () => {
      const base = barbarian(5, "one");
      const probe = deriveCharacter(base, rageCatalog, raging);
      const [attack] = probe.attacks;
      if (!attack) throw new Error("expected an attack");
      const key = `${overrideKey("attacks", attack, base)}.damage.modifier`;
      const block = deriveCharacter({ ...base, overrides: { [key]: 9 } }, rageCatalog, raging);
      const modifier = block.attacks[0]?.damage?.modifier;
      expect(modifier?.manual).toBe(9);
      expect(modifier?.terms.map((term) => term.label)).toContain("Rage");
    });

    it("applies nothing without a state, as a character not raging", () => {
      expect(
        deriveCharacter(barbarian(5, "one"), rageCatalog).defenses.computed.resistances,
      ).toEqual([]);
    });
  });

  describe("overrides", () => {
    const withOverrides = (overrides: CharacterDefinition["overrides"]) =>
      deriveCharacter({ ...equipped, overrides }, catalog);

    it("folds each override into the field its key names, leaving the computed side alone", () => {
      const block = withOverrides({
        armorClass: 20,
        "abilityModifiers.dex": 5,
        "skills.Stealth|XPHB.modifier": 12,
      });

      expect(block.armorClass).toEqual({ ...derived.armorClass, manual: 20 });
      expect(derivedValue(block.abilityModifiers.dex)).toBe(5);
      const stealth = block.skills.find((skill) => skill.ref.name === "Stealth");
      expect(stealth?.modifier).toEqual({
        computed: 9,
        manual: 12,
        terms: stealth?.modifier.terms,
      });
      expect(stealth?.passive.manual).toBeNull();
    });

    it("returns the computed value once the override is cleared", () => {
      const overridden = withOverrides({ armorClass: 20 });
      const cleared = withOverrides({});

      expect(derivedValue(overridden.armorClass)).toBe(20);
      expect(cleared.armorClass).toEqual(derived.armorClass);
      expect(derivedValue(cleared.armorClass)).toBe(17);
    });

    it("keeps an override through a level-up that moves the computed value", () => {
      const fighter = { name: "Fighter", source: "XPHB" };
      const leveled = deriveCharacter(
        {
          ...equipped,
          levels: [...equipped.levels, { class: fighter }],
          overrides: { hitPointMaximum: 99 },
        },
        { ...catalog, hitDice: new Map([...hitDice, [entryKey(fighter), 10 as const]]) },
      );

      expect(leveled.hitPointMaximum.computed).toBeGreaterThan(derived.hitPointMaximum.computed);
      expect(derivedValue(leveled.hitPointMaximum)).toBe(99);
    });

    it("leaves unapplied a key naming no field, rather than refusing the block", () => {
      expect(withOverrides({ "skills.Juggling|XPHB.modifier": 4 })).toEqual(derived);
    });

    it("leaves unapplied a value its field refuses, and applies the rest", () => {
      const block = withOverrides({ armorClass: "high", initiative: 6 });

      expect(block.armorClass).toEqual(derived.armorClass);
      expect(derivedValue(block.initiative)).toBe(6);
    });

    it("leaves unapplied a refused value inside a list element or a nested object", () => {
      const block = withOverrides({
        "skills.Stealth|XPHB.modifier": "x",
        speed: { walk: -5 },
        "skills.Deception|XPHB.modifier": 8,
      });

      expect(block.skills).toEqual(
        derived.skills.map((skill) =>
          skill.ref.name === "Deception"
            ? { ...skill, modifier: { ...skill.modifier, manual: 8 } }
            : skill,
        ),
      );
      expect(block.speed).toEqual(derived.speed);
    });

    it("never rewrites the stored override it refuses", () => {
      const overrides = { speed: { walk: -5 } };
      deriveCharacter({ ...equipped, overrides }, catalog);

      expect(overrides).toEqual({ speed: { walk: -5 } });
    });

    it("names a hit die pool, a caster and a weapon by what they are", () => {
      const block = withOverrides({
        "hitDice.8.total": 7,
        "spellcasting.catalog|Warlock|XPHB.saveDc": 18,
        "attacks.catalog|Dagger|XPHB#0.attackBonus": 9,
      });

      expect(block.hitDice[0]?.total.manual).toBe(7);
      expect(block.spellcasting[0]?.saveDc.manual).toBe(18);
      expect(block.attacks.find((attack) => attack.entry === 0)?.attackBonus.manual).toBe(9);
    });

    it("folds an override under the key overrideKey names for a list element", () => {
      const [attack] = derived.attacks;
      if (!attack) throw new Error("expected an attack");
      const block = withOverrides({
        [`${overrideKey("attacks", attack, equipped)}.attackBonus`]: 9,
      });

      expect(block.attacks[0]?.attackBonus.manual).toBe(9);
    });

    it("folds every key shape the sheet writes into the field it names", () => {
      const definition = equipped;
      const base = deriveCharacter(definition, catalog);
      const [skill] = base.skills;
      const [caster] = base.spellcasting;
      const [pool] = base.hitDice;
      const [attack] = base.attacks;
      if (!skill || !caster || !pool || !attack || !base.pactSlots) {
        throw new Error("expected every list the sheet overrides to hold an element");
      }
      const at = (list: Parameters<typeof overrideKey>[0], element: unknown, field: string) =>
        `${overrideKey(list, element as never, definition)}.${field}`;
      const cases: [string, (block: CharacterDerived) => unknown][] = [
        ["abilityScores.str", (block) => block.abilityScores.str?.manual],
        ["abilityModifiers.dex", (block) => block.abilityModifiers.dex?.manual],
        ["savingThrows.wis", (block) => block.savingThrows.wis?.manual],
        ["proficiencyBonus", (block) => block.proficiencyBonus.manual],
        ["hitPointMaximum", (block) => block.hitPointMaximum.manual],
        ["carryingCapacity", (block) => block.carryingCapacity.manual],
        ["attunementSlots", (block) => block.attunementSlots.manual],
        ["weaponMasteryLimit", (block) => block.weaponMasteryLimit.manual],
        ["pactSlots.total", (block) => block.pactSlots?.total.manual],
        [at("skills", skill, "passive"), (block) => block.skills[0]?.passive.manual],
        [at("skills", skill, "modifier"), (block) => block.skills[0]?.modifier.manual],
        [at("spellcasting", caster, "saveDc"), (block) => block.spellcasting[0]?.saveDc.manual],
        [at("hitDice", pool, "total"), (block) => block.hitDice[0]?.total.manual],
        [at("attacks", attack, "critThreshold"), (block) => block.attacks[0]?.critThreshold.manual],
        [
          at("attacks", attack, "damage.modifier"),
          (block) => block.attacks[0]?.damage?.modifier.manual,
        ],
      ];
      for (const [key, read] of cases) {
        const block = deriveCharacter({ ...definition, overrides: { [key]: 3 } }, catalog);
        expect(read(block), key).toBe(3);
      }
    });

    it("keeps a weapon's override on it when an item lands ahead of it", () => {
      const block = deriveCharacter(
        {
          ...equipped,
          inventory: [
            { ref: STUDDED_LEATHER, quantity: 1, carried: true, equipped: false, attuned: false },
            ...equipped.inventory,
          ],
          overrides: { "attacks.catalog|Dagger|XPHB#0.attackBonus": 9 },
        },
        catalog,
      );

      expect(block.attacks.find((attack) => attack.entry === 1)?.attackBonus.manual).toBe(9);
    });
  });
});
