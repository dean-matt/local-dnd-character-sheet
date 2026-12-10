import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type CharacterDefinition,
  type CharacterDerived,
  characterDefinitionSchema,
  defaultCharacterState,
} from "@dnd/character";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { z } from "zod";
import {
  insertCharacter,
  undoChanges,
  updateCharacterDefinition,
  updateCharacterState,
} from "../db/queries/characters.ts";
import { publishDerivedFixture } from "../db/queries/contentFixture.ts";
import {
  deleteHomebrewSubrace,
  insertHomebrewClass,
  insertHomebrewFeat,
  insertHomebrewItem,
  insertHomebrewOptionalFeature,
  insertHomebrewRace,
  insertHomebrewSkill,
  insertHomebrewSubclass,
  insertHomebrewSubrace,
  replaceHomebrewClassFeatures,
  replaceHomebrewClassResources,
  replaceHomebrewSubclassFeatures,
} from "../db/queries/homebrew.ts";
import {
  deleteHomebrewFeatureEffect,
  insertHomebrewFeatureEffect,
} from "../db/queries/homebrew-feature-effects.ts";
import { openTestDatabases } from "../db/testDatabases.ts";
import { derivedRoutes } from "./derived.ts";

const FIGHTER = { name: "Fighter", source: "PHB" };
const BARBARIAN = { name: "Barbarian", source: "PHB" };
const PALADIN = { name: "Paladin", source: "PHB" };
const WARLOCK = { name: "Warlock", source: "XPHB" };
const ELDRITCH_KNIGHT = { name: "Eldritch Knight", source: "PHB" };
const FIGHTER_ONE = { name: "Fighter", source: "XPHB" };
const ELDRITCH_KNIGHT_ONE = { name: "Eldritch Knight", source: "XPHB" };
const BLIND_FIGHTING = { name: "Blind Fighting", source: "XPHB" };
const ELF = { name: "Elf", source: "PHB" };
const PLATE = { name: "Plate Armor", source: "PHB" };
const SHIELD = { name: "Shield", source: "PHB" };
const PLUS_ONE = { name: "+1 Armor", source: "DMG" };
const BAG = { name: "Bag of Holding", source: "DMG" };
const BACKPACK = { name: "Backpack", source: "PHB" };
const BARDING = { name: "Barding", source: "PHB" };
const LONGSWORD = { name: "Longsword", source: "PHB" };
const PLUS_ONE_WEAPON = { name: "+1 Weapon", source: "DMG" };
const DAGGER_OF_VENOM = { name: "Dagger of Venom", source: "DMG" };
const DWARF = { name: "Dwarf", source: "PHB" };

/** The roll effects beside the Fey Ancestry every elf here carries. */
const itemEffects = (block: CharacterDerived) =>
  block.rollEffects.computed.filter(({ source }) => source !== "Fey Ancestry");
const DRAGONBORN = { name: "Dragonborn", source: "PHB" };
const FIRE_RESISTANCE = { name: "Armor of Fire Resistance", source: "DMG" };
const HILL_BELT = { name: "Belt of Hill Giant Strength", source: "DMG" };
const RING_OF_PROTECTION = { name: "Ring of Protection", source: "DMG" };
const WAR_MAGE = { name: "Wand of the War Mage +1", source: "DMG" };
const BOOTS_OF_SPEED = { name: "Boots of Haste", source: "DMG" };
const PERIAPT = { name: "Periapt of Proof against Poison", source: "DMG" };
const MANTLE = { name: "Mantle of Spell Resistance", source: "DMG" };
const HOLY_AVENGER = { name: "Holy Avenger", source: "DMG" };
const MACE = { name: "Mace", source: "XPHB" };
const WAND_OF_ORCUS = { name: "Wand of Orcus", source: "XDMG" };
const SHORTBOW = { name: "Shortbow", source: "PHB" };
const ARROWS = { name: "Arrows (20)", source: "PHB" };
const ARROW = { name: "Arrow", source: "PHB" };

const item = (ref: { name: string; source: string }, kind: string, json: object) => ({
  ...ref,
  edition: "classic",
  kind,
  type: null,
  rarity: null,
  requires_attunement: 0 as const,
  json: JSON.stringify({ ...ref, ...json }),
});

const skill = (name: string, source: string, edition: string, ability: string) => ({
  kind: "skill",
  name,
  source,
  edition,
  json: JSON.stringify({ name, source, ability }),
});

const INFERNAL_CONSTITUTION = { name: "Infernal Constitution", source: "XGE" };
const RESILIENT = { name: "Resilient", source: "PHB" };

const definitionWith = (
  overrides: Partial<z.input<typeof characterDefinitionSchema>> = {},
): CharacterDefinition =>
  characterDefinitionSchema.parse({
    name: "Vex",
    edition: "classic",
    levels: [{ class: FIGHTER }, { class: FIGHTER }, { class: FIGHTER, subclass: ELDRITCH_KNIGHT }],
    race: ELF,
    subrace: { name: "Wood", source: "PHB" },
    background: { name: "Soldier", source: "PHB" },
    abilityScores: { str: 16, dex: 14, con: 14, int: 12, wis: 10, cha: 8 },
    proficiencies: {
      savingThrows: ["str", "con"],
      skills: [],
      armor: ["Light", "Medium", "Heavy", "Shields"],
      weapons: [],
      tools: [],
      languages: [],
    },
    inventory: [
      { ref: PLATE, equipped: true },
      { ref: SHIELD, equipped: true },
    ],
    spells: [],
    ...overrides,
  });

describe("derivedRoutes", () => {
  let dataDir: string;
  let opened: ReturnType<typeof openTestDatabases>;
  let routes: ReturnType<typeof derivedRoutes>;

  const store = (definition: CharacterDefinition) =>
    insertCharacter(opened.charactersDb, { id: "1", definition });

  const derived = async (): Promise<CharacterDerived> => {
    const res = await routes.request("/characters/1/derived");
    expect(res.status).toBe(200);
    return res.json();
  };

  beforeAll(() => {
    dataDir = mkdtempSync(join(tmpdir(), "derived-routes-"));
    publishDerivedFixture(dataDir, {
      classes: [
        { ...FIGHTER, edition: "classic", hit_die: 10, json: JSON.stringify(FIGHTER) },
        { ...FIGHTER_ONE, edition: "one", hit_die: 10, json: JSON.stringify(FIGHTER_ONE) },
        { ...BARBARIAN, edition: "classic", hit_die: 12, json: JSON.stringify(BARBARIAN) },
        {
          ...PALADIN,
          edition: "classic",
          hit_die: 10,
          json: JSON.stringify({
            ...PALADIN,
            spellcastingAbility: "cha",
            casterProgression: "1/2",
            preparedSpells: "<$level$> / 2 + <$cha_mod$>",
          }),
        },
        {
          ...WARLOCK,
          edition: "one",
          hit_die: 8,
          json: JSON.stringify({
            ...WARLOCK,
            spellcastingAbility: "cha",
            casterProgression: "pact",
          }),
        },
      ],
      classResources: [
        ...[
          [2, "2"],
          [3, "3"],
          [20, "Unlimited"],
        ].flatMap(([level, value]) => [
          {
            class_name: "Barbarian",
            class_source: "PHB",
            level: Number(level),
            resource_key: "rages",
            value: String(value),
          },
          {
            class_name: "Barbarian",
            class_source: "PHB",
            level: Number(level),
            resource_key: "rage_damage",
            value: "+2",
          },
        ]),
        {
          class_name: "Warlock",
          class_source: "XPHB",
          level: 1,
          resource_key: "prepared_spells",
          value: "2",
        },
        {
          class_name: "Fighter",
          class_source: "XPHB",
          level: 3,
          resource_key: "weapon_mastery",
          value: "3",
        },
      ],
      spellSlots: [
        { class_name: "Paladin", class_source: "PHB", level: 2, slot_level: 1, slots: 2 },
        { class_name: "Warlock", class_source: "XPHB", level: 1, slot_level: 1, slots: 1 },
      ],
      subclassResources: [
        {
          class_name: "Fighter",
          class_source: "XPHB",
          subclass_name: "Eldritch Knight",
          subclass_source: "XPHB",
          level: 3,
          resource_key: "prepared_spells",
          value: "3",
        },
        ...["energy_die_number", "energy_die_size"].map((resource_key) => ({
          class_name: "Fighter",
          class_source: "XPHB",
          subclass_name: "Psi Warrior",
          subclass_source: "XPHB",
          level: 3,
          resource_key,
          value: resource_key === "energy_die_number" ? "4" : "D6",
        })),
      ],
      subclassSpellSlots: [
        {
          class_name: "Fighter",
          class_source: "PHB",
          subclass_name: "Eldritch Knight",
          subclass_source: "PHB",
          level: 3,
          slot_level: 1,
          slots: 2,
        },
      ],
      subclasses: [
        {
          name: "Eldritch Knight",
          source: "PHB",
          short_name: "Eldritch Knight",
          class_name: "Fighter",
          class_source: "PHB",
          edition: "classic",
          json: JSON.stringify({
            name: "Eldritch Knight",
            spellcastingAbility: "int",
            casterProgression: "1/3",
          }),
        },
        {
          ...ELDRITCH_KNIGHT_ONE,
          short_name: "Eldritch Knight",
          class_name: "Fighter",
          class_source: "XPHB",
          edition: "one",
          json: JSON.stringify({
            ...ELDRITCH_KNIGHT_ONE,
            spellcastingAbility: "int",
            casterProgression: "1/3",
          }),
        },
        {
          name: "Path of the Ancestral Guardian",
          source: "XGE",
          short_name: "Ancestral Guardian",
          class_name: "Barbarian",
          class_source: "PHB",
          edition: "classic",
          json: JSON.stringify({
            name: "Path of the Ancestral Guardian",
            spellcastingAbility: "wis",
            additionalSpells: [{ innate: { "10": ["augury", "clairvoyance"] } }],
          }),
        },
      ],
      feats: [
        {
          ...INFERNAL_CONSTITUTION,
          edition: "classic",
          json: JSON.stringify({ ...INFERNAL_CONSTITUTION, resist: ["cold", "poison"] }),
        },
        {
          ...BLIND_FIGHTING,
          edition: "classic",
          json: JSON.stringify({ ...BLIND_FIGHTING, senses: [{ blindsight: 10 }] }),
        },
        {
          ...RESILIENT,
          edition: "classic",
          json: JSON.stringify({
            ...RESILIENT,
            savingThrowProficiencies: [{ choose: { from: ["str", "dex", "con", "wis"] } }],
          }),
        },
      ],
      races: [
        { ...ELF, edition: "classic", json: JSON.stringify({ size: ["M"], speed: 30 }) },
        { ...DWARF, edition: "classic", json: JSON.stringify({ size: ["M"], speed: 25 }) },
        {
          ...DRAGONBORN,
          edition: "classic",
          json: JSON.stringify({
            size: ["M"],
            speed: 30,
            resist: [{ choose: { from: ["acid", "cold", "fire", "lightning", "poison"] } }],
          }),
        },
      ],
      subraces: [
        {
          name: "Wood",
          source: "PHB",
          race_name: "Elf",
          race_source: "PHB",
          edition: "classic",
          json: JSON.stringify({ size: ["M"], speed: 35, darkvision: 60 }),
        },
        {
          name: "Hill",
          source: "PHB",
          race_name: "Dwarf",
          race_source: "PHB",
          edition: "classic",
          json: JSON.stringify({ size: ["M"], speed: 25, resist: ["poison"] }),
        },
      ],
      items: [
        item(PLATE, "baseitem", {
          type: "HA",
          ac: 18,
          armor: true,
          weight: 65,
          stealth: true,
          strength: "15",
        }),
        item(SHIELD, "baseitem", { type: "S", ac: 2, weight: 6 }),
        item(BAG, "item", { weight: 15, containerCapacity: { weight: [500], weightless: true } }),
        item(BACKPACK, "baseitem", { weight: 5, containerCapacity: { weight: [30] } }),
        item(PLUS_ONE, "magicvariant", {
          type: "GV",
          requires: [{ armor: true }],
          inherits: { namePrefix: "+1 ", source: "DMG", bonusAc: "+1" },
        }),
        item(LONGSWORD, "baseitem", {
          type: "M",
          weaponCategory: "martial",
          weapon: true,
          property: ["V"],
          dmg1: "1d8",
          dmg2: "1d10",
          dmgType: "S",
          weight: 3,
        }),
        item(MACE, "baseitem", {
          type: "M|XPHB",
          weaponCategory: "simple",
          weapon: true,
          dmg1: "1d6",
          dmgType: "B",
          mastery: ["Sap|XPHB"],
        }),
        item(SHORTBOW, "baseitem", {
          type: "R",
          weaponCategory: "simple",
          weapon: true,
          dmg1: "1d6",
          dmgType: "P",
          range: "80/320",
          ammoType: "arrow|phb",
        }),
        item(ARROWS, "baseitem", {
          type: "A",
          packContents: [{ item: "arrow|phb", quantity: 20 }],
        }),
        item(ARROW, "baseitem", { type: "A" }),
        item(WAND_OF_ORCUS, "item", {
          type: "M|XPHB",
          weaponCategory: "simple",
          baseItem: "mace|xphb",
          dmg1: "1d6",
          dmgType: "B",
        }),
        item(DAGGER_OF_VENOM, "item", {
          type: "M",
          weaponCategory: "simple",
          baseItem: "dagger|phb",
          property: ["F", "L", "T"],
          dmg1: "1d4",
          dmgType: "P",
          bonusWeapon: "+1",
        }),
        item(PLUS_ONE_WEAPON, "magicvariant", {
          type: "GV",
          requires: [{ weapon: true }],
          inherits: { namePrefix: "+1 ", source: "DMG", bonusWeapon: "+1" },
        }),
        item(FIRE_RESISTANCE, "magicvariant", {
          type: "GV",
          requires: [{ armor: true }],
          inherits: {
            nameSuffix: " of Fire Resistance",
            source: "DMG",
            reqAttune: true,
            resist: ["fire"],
          },
        }),
        item(HILL_BELT, "item", { ability: { static: { str: 21 } } }),
        item(RING_OF_PROTECTION, "item", {
          bonusAc: "+1",
          bonusSavingThrow: "+1",
        }),
        item(WAR_MAGE, "item", {
          reqAttune: true,
          bonusSpellAttack: "+1",
          bonusSpellSaveDc: "+1",
        }),
        item(BOOTS_OF_SPEED, "item", {
          reqAttune: true,
          modifySpeed: { multiply: { walk: 2 } },
          vulnerable: ["fire"],
          grantsLanguage: true,
          critThreshold: 19,
        }),
        item(PERIAPT, "item", { immune: ["poison"], conditionImmune: ["poisoned"] }),
        item(MANTLE, "item", { reqAttune: true }),
        item(HOLY_AVENGER, "magicvariant", {
          type: "GV",
          requires: [{ weapon: true }],
          inherits: { namePrefix: "Holy Avenger ", source: "DMG", reqAttune: true },
        }),
        item(BARDING, "magicvariant", {
          type: "GV",
          requires: [{ armor: true }],
          inherits: {
            nameSuffix: " Barding",
            source: "PHB",
            weightExpression: "[[baseItem.weight]] * 2",
          },
        }),
      ],
      lookups: [
        skill("Athletics", "PHB", "classic", "str"),
        skill("Athletics", "XPHB", "one", "str"),
        skill("Stealth", "PHB", "classic", "dex"),
      ],
    });
  });

  afterAll(() => {
    rmSync(dataDir, { recursive: true, force: true });
  });

  beforeEach(() => {
    opened = openTestDatabases();
    routes = derivedRoutes(opened.charactersDb, dataDir, opened.homebrewDb);
  });

  afterEach(() => {
    opened.charactersDb.$client.close();
    opened.homebrewDb.$client.close();
  });

  it("404s an id that names no character", async () => {
    const res = await routes.request("/characters/nobody/derived");
    expect(res.status).toBe(404);
  });

  it("derives the block from the catalog rows the character names", async () => {
    store(definitionWith());
    const block = await derived();

    expect(block.hitPointMaximum.computed).toBe(10 + 6 + 6 + 3 * 2);
    expect(block.armorClass.computed).toBe(20);
    expect(block.size.computed).toBe("medium");
    expect(block.speed.computed).toEqual({ walk: 35 });
    expect(block.spellcasting).toEqual([
      expect.objectContaining({ class: FIGHTER, ability: "int" }),
    ]);
    expect(block.skills.map((entry) => entry.ref)).toEqual([
      { name: "Athletics", source: "PHB" },
      { name: "Stealth", source: "PHB" },
    ]);
  });

  it("gives a class its casting ability from its first spell slot", async () => {
    store(definitionWith({ levels: [{ class: PALADIN }] }));
    expect((await derived()).spellcasting).toEqual([]);

    updateCharacterDefinition(
      opened.charactersDb,
      "1",
      definitionWith({ levels: [{ class: PALADIN }, { class: PALADIN }] }),
    );
    expect((await derived()).spellcasting).toEqual([
      expect.objectContaining({ class: PALADIN, ability: "cha" }),
    ]);
  });

  it("gives a subclass its casting ability from the level its first spell arrives", async () => {
    const barbarian = (level: number) =>
      definitionWith({
        levels: Array.from({ length: level }, (_, i) => ({
          class: BARBARIAN,
          ...(i === 2 && { subclass: { name: "Path of the Ancestral Guardian", source: "XGE" } }),
        })),
      });
    store(barbarian(9));
    expect((await derived()).spellcasting).toEqual([]);

    updateCharacterDefinition(opened.charactersDb, "1", barbarian(10));
    expect((await derived()).spellcasting).toEqual([
      expect.objectContaining({ class: BARBARIAN, ability: "wis" }),
    ]);
  });

  it("reads a third caster's slots off its subclass's table", async () => {
    store(definitionWith());
    const block = await derived();
    expect(block.spellSlots).toEqual([
      { level: 1, total: { computed: 2, manual: null, terms: [] } },
    ]);
    expect(block.spellcasting[0]).not.toHaveProperty("preparedSpells");
  });

  it("reads a third caster's printed prepared count off its subclass's table", async () => {
    store(
      definitionWith({
        edition: "one",
        levels: [
          { class: FIGHTER_ONE },
          { class: FIGHTER_ONE },
          { class: FIGHTER_ONE, subclass: ELDRITCH_KNIGHT_ONE },
        ],
      }),
    );
    expect((await derived()).spellcasting[0]?.preparedSpells?.computed).toBe(3);
  });

  it("counts a classic prepared list from the formula the class row prints", async () => {
    store(definitionWith({ levels: [{ class: PALADIN }, { class: PALADIN }] }));
    const [paladin] = (await derived()).spellcasting;
    // Half of level 2, and Charisma 8's -1, floored at one.
    expect(paladin?.preparedSpells?.computed).toBe(1);
  });

  it("reads a printed prepared count and pact slots off the class table", async () => {
    store(definitionWith({ levels: [{ class: WARLOCK }] }));
    const block = await derived();
    expect(block.spellcasting[0]?.preparedSpells?.computed).toBe(2);
    expect(block.pactSlots).toEqual({ level: 1, total: { computed: 1, manual: null, terms: [] } });
    expect(block.spellSlots).toEqual([]);
  });

  it("reads the multiclass table once two classes cast", async () => {
    store(
      definitionWith({
        levels: [
          { class: FIGHTER },
          { class: FIGHTER },
          { class: FIGHTER, subclass: ELDRITCH_KNIGHT },
          { class: PALADIN },
          { class: PALADIN },
        ],
      }),
    );
    // Caster level 1 + 1 = 2, where the two tables summed would give four slots.
    expect((await derived()).spellSlots.map((slot) => slot.total.computed)).toEqual([3]);
  });

  it("adds an equipped magic variant's bonus to its base item's armor class", async () => {
    store(definitionWith({ inventory: [{ ref: PLATE, variant: PLUS_ONE, equipped: true }] }));
    expect((await derived()).armorClass.computed).toBe(19);
  });

  it("weighs the load, a variant's own weight and an item that resolves to nothing included", async () => {
    store(
      definitionWith({
        inventory: [
          { ref: PLATE, equipped: true },
          { ref: PLATE, variant: BARDING, carried: true },
          { ref: SHIELD, quantity: 2 },
          { ref: { name: "Lost", source: "PHB" } },
        ],
        money: { gold: 50 },
        houseRules: { encumbrance: true },
      }),
    );
    const block = await derived();

    expect(block.carriedWeight).toBe(65 + 130 + 12 + 1);
    expect(block.carryingCapacity.computed).toBe(16 * 15);
    expect(block.encumbrance).toBe("heavilyEncumbered");
    expect(block.attunementSlots.computed).toBe(3);
  });

  it("weighs a pack's contents but not a Bag of Holding's, and warns of an overfull pack", async () => {
    store(
      definitionWith({
        inventory: [
          { ref: BAG, id: "bag" },
          { ref: PLATE, inside: "bag" },
          { ref: BACKPACK, id: "pack" },
          { ref: SHIELD, quantity: 6, inside: "pack" },
        ],
      }),
    );
    const block = await derived();

    expect(block.carriedWeight).toBe(15 + 5 + 36);
    expect(block.containers).toEqual([
      { entry: 0, name: "Bag of Holding", overflow: [] },
      { entry: 2, name: "Backpack", overflow: [{ excess: 6, unit: "lb" }] },
    ]);
  });

  it("attacks with a magic variant's bonus, tracing it to the variant", async () => {
    store(
      definitionWith({
        proficiencies: { ...definitionWith().proficiencies, weapons: ["Martial"] },
        inventory: [{ ref: LONGSWORD, variant: PLUS_ONE_WEAPON, grip: "two-handed" }],
      }),
    );
    const [attack] = (await derived()).attacks;

    expect(attack?.attackBonus.computed).toBe(3 + 2 + 1);
    expect(attack?.attackBonus.terms).toContainEqual({
      label: "Magic",
      value: 1,
      reference: PLUS_ONE_WEAPON,
    });
    expect(attack?.damage).toMatchObject({
      dice: "1d10",
      type: "slashing",
      modifier: { computed: 3 + 1 },
    });
  });

  it("grants a named weapon's proficiency to a magic item built on it", async () => {
    store(
      definitionWith({
        proficiencies: { ...definitionWith().proficiencies, weapons: ["Dagger"] },
        inventory: [{ ref: DAGGER_OF_VENOM }],
      }),
    );
    const [attack] = (await derived()).attacks;

    expect(attack?.attackBonus.terms).toContainEqual({ label: "Proficiency", value: 2 });
    expect(attack?.attackBonus.computed).toBe(3 + 2 + 1);
  });

  it("lists the rages a Barbarian's table prints at each level, and undoes a level-up with them", async () => {
    const barbarian = (count: number) =>
      definitionWith({ levels: Array.from({ length: count }, () => ({ class: BARBARIAN })) });
    const rages = async () =>
      (await derived()).classResources.map((pool) => [pool.key, pool.maximum?.computed ?? null]);
    store(barbarian(2));
    expect(await rages()).toEqual([["rages", 2]]);

    updateCharacterDefinition(opened.charactersDb, "1", barbarian(3));
    expect(await rages()).toEqual([["rages", 3]]);
    expect(undoChanges(opened.charactersDb, "1")?.kind).toBe("restored");
    expect(await rages()).toEqual([["rages", 2]]);

    updateCharacterDefinition(opened.charactersDb, "1", barbarian(20));
    expect(await rages()).toEqual([["rages", null]]);
  });

  it("applies a rage's benefits only while the play state holds the rage", async () => {
    store(
      definitionWith({
        levels: [{ class: BARBARIAN }, { class: BARBARIAN }],
        inventory: [{ ref: LONGSWORD }],
      }),
    );
    const modifier = async () => (await derived()).attacks[0]?.damage?.modifier.computed;
    const resisted = async () => (await derived()).defenses.computed.resistances;
    expect(await modifier()).toBe(3);
    expect(await resisted()).toEqual([]);

    const state = defaultCharacterState();
    updateCharacterState(opened.charactersDb, "1", { ...state, activeEffects: [{ name: "Rage" }] });
    expect(await modifier()).toBe(5);
    expect((await resisted()).map((resistance) => resistance.from)).toEqual([
      ["Rage"],
      ["Rage"],
      ["Rage"],
    ]);

    updateCharacterState(opened.charactersDb, "1", state);
    expect(await modifier()).toBe(3);
  });

  it("lists the pool a subclass table prints beside the class table's", async () => {
    store(
      definitionWith({
        levels: [
          { class: FIGHTER_ONE },
          { class: FIGHTER_ONE },
          { class: FIGHTER_ONE, subclass: { name: "Psi Warrior", source: "XPHB" } },
        ],
      }),
    );
    expect(
      (await derived()).classResources.map((pool) => [pool.key, pool.maximum?.computed ?? null]),
    ).toEqual([["energy_die_number", 4]]);
  });

  it("lets a Fighter master three kinds and shows a chosen one's mastery, magic items included", async () => {
    store(
      definitionWith({
        edition: "one",
        levels: [{ class: FIGHTER_ONE }, { class: FIGHTER_ONE }, { class: FIGHTER_ONE }],
        weaponMasteries: [MACE],
        inventory: [{ ref: MACE }, { ref: WAND_OF_ORCUS }, { ref: LONGSWORD }],
      }),
    );
    const block = await derived();

    expect(block.weaponMasteryLimit.computed).toBe(3);
    expect(block.weaponMasteryLimit.terms).toEqual([
      { label: "Fighter", value: 3, reference: FIGHTER_ONE },
    ]);
    expect(block.attacks.map((attack) => attack.mastery)).toEqual([
      [{ name: "Sap", source: "XPHB" }],
      [{ name: "Sap", source: "XPHB" }],
      [],
    ]);
  });

  it("shows a ranged weapon's range and lists the loose ammunition it fires, leaving a pack out", async () => {
    store(
      definitionWith({
        inventory: [
          { ref: SHORTBOW, equipped: true },
          { ref: ARROWS, quantity: 2 },
          { ref: ARROW, quantity: 3 },
        ],
      }),
    );
    const [attack] = (await derived()).attacks;

    expect(attack).toMatchObject({
      range: { normal: 80, long: 320 },
      ammunition: { type: "arrow|phb", stacks: [{ entry: 2, quantity: 3 }] },
      reload: null,
    });
  });

  it("holds a versatile weapon one-handed while it and a shield are both equipped", async () => {
    store(
      definitionWith({
        inventory: [
          { ref: SHIELD, equipped: true },
          { ref: LONGSWORD, equipped: true, grip: "two-handed" },
        ],
      }),
    );
    const [attack] = (await derived()).attacks;

    expect(attack?.entry).toBe(1);
    expect(attack?.damage?.dice).toBe("1d8");
    expect(attack?.grip).toEqual({ held: "one-handed", twoHandedBlocked: true });
  });

  it("gathers the subrace's defenses and those of an attuned variant and an equipped item", async () => {
    store(
      definitionWith({
        race: DWARF,
        subrace: { name: "Hill", source: "PHB" },
        inventory: [
          { ref: PLATE, variant: FIRE_RESISTANCE, equipped: true, attuned: true },
          { ref: PERIAPT, equipped: true },
        ],
      }),
    );

    expect((await derived()).defenses.computed).toEqual({
      resistances: [
        { name: "poison", from: ["Dwarf (Hill)"] },
        { name: "fire", from: ["Plate Armor of Fire Resistance"] },
      ],
      damageImmunities: [{ name: "poison", from: [PERIAPT.name] }],
      conditionImmunities: [{ name: "poisoned", from: [PERIAPT.name] }],
      vulnerabilities: [],
      resistanceChoice: null,
    });
  });

  it("adds what a feat grants and the saving throw picked from it, and drops both with the feat", async () => {
    store(definitionWith());
    const bare = await derived();
    updateCharacterDefinition(
      opened.charactersDb,
      "1",
      definitionWith({
        feats: [
          { ref: INFERNAL_CONSTITUTION },
          { ref: RESILIENT, picks: { savingThrows: ["wis"] } },
        ],
      }),
    );
    const taken = await derived();
    expect(taken.defenses.computed.resistances).toContainEqual({
      name: "cold",
      from: [INFERNAL_CONSTITUTION.name],
    });
    expect(taken.featGrants.computed.savingThrows).toEqual([
      { name: "wis", from: [RESILIENT.name] },
    ]);
    expect(taken.savingThrows.wis.computed).toBe(bare.savingThrows.wis.computed + 2);
    updateCharacterDefinition(opened.charactersDb, "1", definitionWith());
    expect(await derived()).toEqual(bare);
  });

  it("applies the mechanics a homebrew feat or optional feature records, as a catalog one does", async () => {
    insertHomebrewFeat(opened.homebrewDb, "alert", {
      name: "Hawk Eyes",
      edition: "classic",
      mechanics: [{ kind: "bonus", target: "initiative", value: 5 }],
    });
    insertHomebrewOptionalFeature(opened.homebrewDb, "stride", {
      name: "Wind Stride",
      edition: "classic",
      featureType: ["EI"],
      mechanics: [{ kind: "bonus", target: "walk", value: 10 }],
    });
    store(definitionWith());
    const bare = await derived();
    updateCharacterDefinition(
      opened.charactersDb,
      "1",
      definitionWith({
        feats: [{ ref: { homebrewId: "alert" } }],
        optionalFeatures: [
          {
            ref: { homebrewId: "stride" },
            featureType: "EI",
            grantedBy: { kind: "class", ref: FIGHTER },
          },
        ],
      }),
    );
    const held = await derived();
    expect(held.initiative.computed).toBe(bare.initiative.computed + 5);
    expect(held.initiative.terms.at(-1)).toMatchObject({ label: "Hawk Eyes", value: 5 });
    expect(held.speed.computed.walk).toBe(bare.speed.computed.walk + 10);
  });

  it("reports the regain a homebrew feat or optional feature records, as a catalog feature's", async () => {
    insertHomebrewFeat(opened.homebrewDb, "font", {
      name: "Wellspring",
      edition: "classic",
      mechanics: [{ kind: "regain", target: "pool", pool: "sorcery_points", count: 2 }],
    });
    insertHomebrewOptionalFeature(opened.homebrewDb, "bargain", {
      name: "Patron's Bargain",
      edition: "classic",
      featureType: ["EI"],
      mechanics: [{ kind: "regain", target: "pactSlots" }],
    });
    store(
      definitionWith({
        feats: [{ ref: { homebrewId: "font" } }],
        optionalFeatures: [
          {
            ref: { homebrewId: "bargain" },
            featureType: "EI",
            grantedBy: { kind: "class", ref: FIGHTER },
          },
        ],
      }),
    );
    expect((await derived()).regains).toEqual([
      {
        feature: { name: "Wellspring", source: "HB" },
        usesKey: "feat|HB|Wellspring",
        target: "pool",
        pool: "sorcery_points",
        count: 2,
      },
      {
        feature: { name: "Patron's Bargain", source: "HB" },
        usesKey: "optionalFeature|HB|Patron's Bargain",
        target: "pactSlots",
      },
    ]);
  });

  it("applies a homebrew effect on a catalog feature in place of its recorded mechanics until it is deleted", async () => {
    const alert = { name: "Alert", source: "PHB" };
    store(definitionWith());
    const bare = await derived();
    updateCharacterDefinition(
      opened.charactersDb,
      "1",
      definitionWith({ feats: [{ ref: alert }] }),
    );
    const recorded = await derived();
    expect(recorded.initiative.computed).toBe(bare.initiative.computed + 5);
    expect(recorded.homebrewEffects).toEqual([]);

    insertHomebrewFeatureEffect(opened.homebrewDb, "ruling", {
      ...alert,
      mechanics: [{ kind: "bonus", target: "initiative", value: 2 }],
    });
    const ruled = await derived();
    expect(ruled.initiative.computed).toBe(bare.initiative.computed + 2);
    expect(ruled.homebrewEffects).toEqual([alert]);

    deleteHomebrewFeatureEffect(opened.homebrewDb, "ruling");
    expect(await derived()).toEqual(recorded);
  });

  describe("a homebrew class feature, subclass feature or race trait that records mechanics", () => {
    const initiative = (value: number) => [{ kind: "bonus", target: "initiative", value }];
    const walk = (value: number) => [{ kind: "bonus", target: "walk", value }];
    const warden = { homebrewId: "c" };

    beforeEach(() => {
      insertHomebrewClass(opened.homebrewDb, "c", {
        name: "Warden",
        edition: "classic",
        hd: { number: 1, faces: 10 },
      });
    });

    const levelsOf = (count: number, subclass?: { homebrewId: string }) =>
      Array.from({ length: count }, (_, index) => ({
        class: warden,
        ...(index === count - 1 && subclass ? { subclass } : {}),
      }));

    it("applies a class feature once its level is reached", async () => {
      store(definitionWith({ levels: levelsOf(1) }));
      const bare = await derived();
      replaceHomebrewClassFeatures(opened.homebrewDb, "c", [
        { name: "Keen Eyes", level: 1, entries: ["See."], mechanics: initiative(3) },
        { name: "Fleet", level: 5, entries: ["Run."], mechanics: walk(10) },
        { name: "Plain", level: 1, entries: ["Nothing."] },
      ]);

      updateCharacterDefinition(opened.charactersDb, "1", definitionWith({ levels: levelsOf(3) }));
      const held = await derived();
      expect(held.initiative.computed).toBe(bare.initiative.computed + 3);
      expect(held.initiative.terms.at(-1)).toMatchObject({ label: "Keen Eyes", value: 3 });
      expect(held.speed.computed.walk).toBe(bare.speed.computed.walk);

      updateCharacterDefinition(opened.charactersDb, "1", definitionWith({ levels: levelsOf(5) }));
      expect((await derived()).speed.computed.walk).toBe(bare.speed.computed.walk + 10);
    });

    it("counts the uses a class feature records under its own key", async () => {
      replaceHomebrewClassFeatures(opened.homebrewDb, "c", [
        {
          name: "Ward",
          level: 2,
          entries: ["Ward."],
          mechanics: [{ kind: "uses", count: 2, reset: "long" }],
        },
      ]);
      store(definitionWith({ levels: levelsOf(2) }));
      expect((await derived()).limitedUses).toContainEqual(
        expect.objectContaining({
          feature: { name: "Ward", source: "HB" },
          origin: "class",
          level: 2,
          key: "feature|Warden|HB|||2|HB|Ward",
          count: 2,
          reset: "long",
        }),
      );
    });

    it("applies a subclass feature of a homebrew class and of a catalog one", async () => {
      insertHomebrewSubclass(opened.homebrewDb, "s", {
        name: "Oak",
        edition: "classic",
        parent: { classId: "c" },
      });
      insertHomebrewSubclass(opened.homebrewDb, "k", {
        name: "Hawk",
        edition: "classic",
        parent: FIGHTER,
      });
      replaceHomebrewSubclassFeatures(opened.homebrewDb, "s", [
        { name: "Root", level: 3, entries: ["Root."], mechanics: initiative(2) },
      ]);
      replaceHomebrewSubclassFeatures(opened.homebrewDb, "k", [
        { name: "Dive", level: 3, entries: ["Dive."], mechanics: walk(10) },
      ]);
      store(definitionWith());
      const bare = await derived();

      updateCharacterDefinition(
        opened.charactersDb,
        "1",
        definitionWith({ levels: levelsOf(3, { homebrewId: "s" }) }),
      );
      const oak = await derived();
      expect(oak.initiative.computed).toBe(bare.initiative.computed + 2);
      expect(oak.initiative.terms.at(-1)).toMatchObject({ label: "Root", value: 2 });

      updateCharacterDefinition(
        opened.charactersDb,
        "1",
        definitionWith({
          levels: [
            { class: FIGHTER },
            { class: FIGHTER },
            { class: FIGHTER, subclass: { homebrewId: "k" } },
          ],
        }),
      );
      expect((await derived()).speed.computed.walk).toBe(bare.speed.computed.walk + 10);
    });

    it("applies a race trait of a homebrew race and of a homebrew subrace", async () => {
      const trait = (name: string, mechanics: object[]) => ({
        type: "entries",
        name,
        entries: ["Trait."],
        mechanics,
      });
      insertHomebrewRace(opened.homebrewDb, "r", {
        name: "Harrier",
        edition: "classic",
        size: ["M"],
        speed: 30,
        entries: [trait("Swift", walk(10)), { type: "entries", name: "Plain", entries: ["x"] }],
      });
      insertHomebrewSubrace(opened.homebrewDb, "sr", {
        name: "Alert",
        edition: "classic",
        parent: { raceId: "r" },
        entries: [trait("Watchful", initiative(1))],
      });
      const harrier = { race: { homebrewId: "r" }, subrace: undefined } as const;
      store(definitionWith({ ...harrier }));
      const race = await derived();
      expect(race.speed.computed.walk).toBe(40);
      expect(race.speed.terms.at(-1)).toMatchObject({
        label: expect.stringContaining("Swift"),
        value: 10,
      });

      updateCharacterDefinition(
        opened.charactersDb,
        "1",
        definitionWith({ ...harrier, subrace: { homebrewId: "sr" } }),
      );
      const subrace = await derived();
      expect(subrace.speed.computed.walk).toBe(40);
      expect(subrace.initiative.terms.at(-1)).toMatchObject({
        label: expect.stringContaining("Watchful"),
        value: 1,
      });
    });

    it("holds a homebrew race's trait and its subrace's trait of the same name", async () => {
      const keen = (mechanics: object[]) => ({
        type: "entries",
        name: "Keen Senses",
        entries: ["Trait."],
        mechanics,
      });
      insertHomebrewRace(opened.homebrewDb, "r", {
        name: "Harrier",
        edition: "classic",
        size: ["M"],
        speed: 30,
        entries: [keen([...walk(10), { kind: "uses", count: 1, reset: "long" }])],
      });
      insertHomebrewSubrace(opened.homebrewDb, "sr", {
        name: "Alert",
        edition: "classic",
        parent: { raceId: "r" },
        entries: [keen([...initiative(1), { kind: "uses", count: 2, reset: "short" }])],
      });
      store(definitionWith({ race: { homebrewId: "r" }, subrace: undefined }));
      const bare = await derived();
      updateCharacterDefinition(
        opened.charactersDb,
        "1",
        definitionWith({ race: { homebrewId: "r" }, subrace: { homebrewId: "sr" } }),
      );

      const both = await derived();
      expect(both.speed.computed.walk).toBe(bare.speed.computed.walk);
      expect(both.initiative.computed).toBe(bare.initiative.computed + 1);
      expect(
        both.limitedUses
          .filter(({ origin }) => origin === "race")
          .map(({ key, count, reset }) => ({ key, count, reset })),
      ).toEqual([
        { key: "trait|homebrew|r|Keen Senses", count: 1, reset: "long" },
        { key: "trait|homebrew|r|1|Keen Senses", count: 2, reset: "short" },
      ]);
    });

    it("starts the effect of a homebrew race's trait apart from its subrace's of the same name", async () => {
      const keen = (mechanics: object[]) => ({
        type: "entries",
        name: "Keen Senses",
        entries: ["Trait."],
        mechanics: [{ kind: "active" }, ...mechanics],
      });
      insertHomebrewRace(opened.homebrewDb, "r", {
        name: "Harrier",
        edition: "classic",
        size: ["M"],
        speed: 30,
        entries: [keen([{ kind: "speed", bonus: 10, while: "active" }])],
      });
      insertHomebrewSubrace(opened.homebrewDb, "sr", {
        name: "Alert",
        edition: "classic",
        parent: { raceId: "r" },
        entries: [keen([{ kind: "speed", bonus: 5, while: "inactive" }])],
      });
      store(definitionWith({ race: { homebrewId: "r" }, subrace: { homebrewId: "sr" } }));
      const race = { name: "Keen Senses", key: "trait|homebrew|r|Keen Senses" };
      const subrace = { name: "Keen Senses", key: "trait|homebrew|r|1|Keen Senses" };
      const walkWith = async (activeEffects: { name: string; key?: string }[]) => {
        updateCharacterState(opened.charactersDb, "1", {
          ...defaultCharacterState(),
          activeEffects,
        });
        return (await derived()).speed.computed.walk;
      };

      expect((await derived()).startableFeatures.map(({ key }) => key)).toEqual([
        race.key,
        subrace.key,
      ]);
      const idle = await walkWith([]);
      expect(await walkWith([race])).toBe(idle + 10);
      expect(await walkWith([subrace])).toBe(idle - 5);
      expect(await walkWith([race, subrace])).toBe(idle + 5);
      expect(await walkWith([{ name: "Keen Senses" }])).toBe(idle + 5);
    });

    it("keys a subrace's trait apart from its race's same-named trait that records nothing", async () => {
      const keen = { type: "entries", name: "Keen Senses", entries: ["Trait."] };
      insertHomebrewRace(opened.homebrewDb, "r", {
        name: "Harrier",
        edition: "classic",
        size: ["M"],
        speed: 30,
        entries: [keen],
      });
      insertHomebrewSubrace(opened.homebrewDb, "sr", {
        name: "Alert",
        edition: "classic",
        parent: { raceId: "r" },
        entries: [{ ...keen, mechanics: [{ kind: "uses", count: 2, reset: "short" }] }],
      });
      store(definitionWith({ race: { homebrewId: "r" }, subrace: { homebrewId: "sr" } }));

      expect(
        (await derived()).limitedUses
          .filter(({ origin }) => origin === "race")
          .map(({ key }) => key),
      ).toEqual(["trait|homebrew|r|1|Keen Senses"]);
    });

    it("applies nothing from a list the sheet cannot read, and still derives", async () => {
      replaceHomebrewClassFeatures(opened.homebrewDb, "c", [
        {
          name: "Odd",
          level: 1,
          entries: ["Odd."],
          mechanics: [{ kind: "levitate" }],
        },
      ]);
      store(definitionWith({ levels: levelsOf(1) }));
      const odd = await derived();
      replaceHomebrewClassFeatures(opened.homebrewDb, "c", []);
      expect((await derived()).initiative).toEqual(odd.initiative);
    });
  });

  it("lists the spell picks a held homebrew feat, class feature and race trait record", async () => {
    const picks = [{ count: 1, level: 0, from: "Druid" }];
    const mechanics = [{ kind: "spells", picks }];
    insertHomebrewFeat(opened.homebrewDb, "gift", { name: "Gift", edition: "classic", mechanics });
    insertHomebrewClass(opened.homebrewDb, "c", {
      name: "Warden",
      edition: "classic",
      hd: { number: 1, faces: 10 },
    });
    replaceHomebrewClassFeatures(opened.homebrewDb, "c", [
      { name: "Lore", level: 2, entries: ["Lore."], mechanics },
      { name: "Later", level: 9, entries: ["Later."], mechanics },
    ]);
    insertHomebrewRace(opened.homebrewDb, "r", {
      name: "Harrier",
      edition: "classic",
      size: ["M"],
      speed: 30,
      entries: [{ type: "entries", name: "Whisper", entries: ["x"], mechanics }],
    });
    store(
      definitionWith({
        feats: [{ ref: { homebrewId: "gift" } }],
        race: { homebrewId: "r" },
        subrace: undefined,
        levels: [{ class: { homebrewId: "c" } }, { class: { homebrewId: "c" } }],
      }),
    );
    expect((await derived()).homebrewSpellPicks).toEqual([
      { origin: "feat", feature: { name: "Gift", source: "HB" }, picks },
      {
        origin: "class",
        feature: { name: "Lore", source: "HB", className: "Warden", classSource: "HB", level: 2 },
        picks,
      },
      { origin: "race", feature: { name: "Whisper", source: "HB" }, picks },
    ]);
  });

  it("applies nothing from a homebrew feat that records no mechanics", async () => {
    insertHomebrewFeat(opened.homebrewDb, "plain", { name: "Plain", edition: "classic" });
    store(definitionWith());
    const bare = await derived();
    updateCharacterDefinition(
      opened.charactersDb,
      "1",
      definitionWith({ feats: [{ ref: { homebrewId: "plain" } }] }),
    );
    expect((await derived()).initiative).toEqual(bare.initiative);
  });

  it("raises a score to an equipped item's, catalog or homebrew", async () => {
    insertHomebrewItem(opened.homebrewDb, "gloves", {
      name: "Gloves of Dexterity",
      edition: "classic",
      ability: { dex: 2 },
    });
    store(
      definitionWith({
        inventory: [
          { ref: HILL_BELT, equipped: true },
          { ref: { homebrewId: "gloves" }, equipped: true },
        ],
      }),
    );
    const worn = await derived();
    expect(worn.abilityScores.str.computed).toBe(21);
    expect(worn.abilityScores.str.terms.at(-1)).toEqual({ label: HILL_BELT.name, value: 5 });
    expect(worn.abilityScores.dex.terms.at(-1)).toEqual({ label: "Gloves of Dexterity", value: 2 });
  });

  it("adds an item's armor class and save bonus, catalog or homebrew, while worn", async () => {
    insertHomebrewItem(opened.homebrewDb, "orb", {
      name: "Warding Orb",
      edition: "classic",
      bonusSavingThrowConcentration: "+2",
    });
    store(definitionWith({ inventory: [{ ref: RING_OF_PROTECTION }] }));
    const bare = await derived();
    updateCharacterDefinition(
      opened.charactersDb,
      "1",
      definitionWith({
        inventory: [
          { ref: RING_OF_PROTECTION, equipped: true },
          { ref: { homebrewId: "orb" }, equipped: true },
        ],
      }),
    );
    const worn = await derived();
    expect(worn.armorClass.computed).toBe(bare.armorClass.computed + 1);
    expect(worn.armorClass.terms.at(-1)).toEqual({ label: RING_OF_PROTECTION.name, value: 1 });
    expect(worn.savingThrows.str.computed).toBe(bare.savingThrows.str.computed + 1);
    expect(worn.concentrationSave?.terms.at(-1)).toEqual({ label: "Warding Orb", value: 2 });
  });

  it("adds an item's spellcasting bonuses, catalog or homebrew, while worn", async () => {
    insertHomebrewItem(opened.homebrewDb, "staff", {
      name: "Staff of Force",
      edition: "classic",
      bonusSpellDamage: "+1",
    });
    store(definitionWith({ inventory: [{ ref: WAR_MAGE }] }));
    const bare = await derived();
    updateCharacterDefinition(
      opened.charactersDb,
      "1",
      definitionWith({
        inventory: [
          { ref: WAR_MAGE, equipped: true, attuned: true },
          { ref: { homebrewId: "staff" }, equipped: true },
        ],
      }),
    );
    const worn = await derived();
    const [before] = bare.spellcasting;
    const [after] = worn.spellcasting;
    expect(after?.attackBonus.computed).toBe((before?.attackBonus.computed ?? 0) + 1);
    expect(after?.saveDc.terms.at(-1)).toEqual({ label: WAR_MAGE.name, value: 1 });
    expect(worn.spellDamageBonus?.terms).toEqual([{ label: "Staff of Force", value: 1 }]);
    expect(bare.spellDamageBonus).toBeNull();
  });

  it("applies an item's speed, vulnerability, grants and critical threshold, catalog or homebrew, while worn", async () => {
    insertHomebrewItem(opened.homebrewDb, "stone", {
      name: "Luckstone",
      edition: "classic",
      bonusAbilityCheck: "+1",
      bonusProficiencyBonus: "+1",
    });
    store(
      definitionWith({ inventory: [{ ref: BOOTS_OF_SPEED }, { ref: { homebrewId: "stone" } }] }),
    );
    const bare = await derived();
    updateCharacterDefinition(
      opened.charactersDb,
      "1",
      definitionWith({
        inventory: [
          { ref: BOOTS_OF_SPEED, equipped: true, attuned: true },
          { ref: { homebrewId: "stone" }, equipped: true },
        ],
      }),
    );
    const worn = await derived();
    expect(worn.speed.computed.walk).toBe(bare.speed.computed.walk * 2);
    expect(worn.defenses.computed.vulnerabilities).toEqual([
      { name: "fire", from: [BOOTS_OF_SPEED.name] },
    ]);
    expect(worn.itemGrants.computed.languages).toEqual([]);
    expect(worn.itemGrants.computed.pending).toEqual([
      { entry: 0, item: BOOTS_OF_SPEED.name, kind: "language" },
    ]);
    expect(worn.proficiencyBonus.computed).toBe(bare.proficiencyBonus.computed + 1);
    expect(worn.initiative.terms.at(-1)).toEqual({ label: "Luckstone", value: 1 });
    expect(bare.speed.terms).toEqual([]);
  });

  it("grants a homebrew item's skill proficiency while worn, and expertise where already proficient", async () => {
    insertHomebrewItem(opened.homebrewDb, "mask", {
      name: "Mask of Shadows",
      edition: "classic",
      skillProficiencies: [{ stealth: true }],
      expertise: [{ stealth: true }],
    });
    const wearing = (worn: boolean, level?: "proficient") =>
      definitionWith({
        inventory: [{ ref: { homebrewId: "mask" }, equipped: worn }],
        proficiencies: {
          savingThrows: [],
          skills: level ? [{ ref: { name: "Stealth", source: "PHB" }, level }] : [],
          armor: [],
          weapons: [],
          tools: [],
          languages: [],
        },
      });
    const stealth = { name: "Stealth", source: "PHB" };
    store(wearing(false));
    expect((await derived()).itemGrants.computed.skills).toEqual([]);

    updateCharacterDefinition(opened.charactersDb, "1", wearing(true));
    expect((await derived()).itemGrants.computed.skills).toEqual([
      { ref: stealth, level: "proficient", from: ["Mask of Shadows"] },
    ]);

    updateCharacterDefinition(opened.charactersDb, "1", wearing(true, "proficient"));
    expect((await derived()).itemGrants.computed.skills).toEqual([
      { ref: stealth, level: "expertise", from: ["Mask of Shadows"] },
    ]);
  });

  it("marks the rolls an item grants advantage on, from the mapping or a homebrew item, while worn", async () => {
    insertHomebrewItem(opened.homebrewDb, "cloak", {
      name: "Cloak of Shadows",
      edition: "classic",
      advantage: [{ mode: "advantage", roll: "skill", target: "Stealth" }],
    });
    store(definitionWith({ inventory: [{ ref: MANTLE }, { ref: { homebrewId: "cloak" } }] }));
    expect(itemEffects(await derived())).toEqual([]);

    updateCharacterDefinition(
      opened.charactersDb,
      "1",
      definitionWith({
        inventory: [
          { ref: MANTLE, equipped: true, attuned: true },
          { ref: { homebrewId: "cloak" }, equipped: true },
        ],
      }),
    );
    expect(itemEffects(await derived())).toEqual([
      { source: MANTLE.name, mode: "advantage", roll: "save", condition: "against spells" },
      { source: "Cloak of Shadows", mode: "advantage", roll: "skill", target: "Stealth" },
    ]);
  });

  it("lists a homebrew skill only on a character that cites it, and marks an item's advantage on its row", async () => {
    insertHomebrewSkill(opened.homebrewDb, "sailing", {
      name: "Sailing",
      edition: "classic",
      ability: "wis",
    });
    insertHomebrewItem(opened.homebrewDb, "compass", {
      name: "Compass",
      edition: "classic",
      advantage: [{ mode: "advantage", roll: "skill", target: "Sailing" }],
    });
    store(definitionWith());
    expect((await derived()).skills.map((entry) => entry.ref.name)).not.toContain("Sailing");

    updateCharacterDefinition(
      opened.charactersDb,
      "1",
      definitionWith({
        proficiencies: {
          ...definitionWith().proficiencies,
          skills: [{ ref: { name: "Sailing", source: "HB" }, level: "proficient" }],
        },
        inventory: [{ ref: { homebrewId: "compass" }, equipped: true }],
      }),
    );
    const block = await derived();
    const row = block.skills.find((entry) => entry.ref.name === "Sailing");
    expect(row).toMatchObject({ ref: { name: "Sailing", source: "HB" }, ability: "wis" });
    expect(block.rollEffects.computed).toContainEqual({
      source: "Compass",
      mode: "advantage",
      roll: "skill",
      target: "Sailing",
    });
  });

  it("derives a held flat homebrew skill from the character's number and level", async () => {
    insertHomebrewSkill(opened.homebrewDb, "cartography", {
      name: "Cartography",
      edition: "classic",
      ability: "flat",
    });
    store(
      definitionWith({
        proficiencies: {
          ...definitionWith().proficiencies,
          skills: [{ ref: { name: "Cartography", source: "HB" }, level: "proficient", flat: 2 }],
        },
      }),
    );

    const row = (await derived()).skills.find((entry) => entry.ref.name === "Cartography");

    expect(row).toMatchObject({
      ability: null,
      modifier: {
        computed: 4,
        terms: [
          { label: "Flat bonus", value: 2 },
          { label: "Proficiency", value: 2 },
        ],
      },
    });
  });

  it("lists the senses of the race, a feat and a homebrew item, the longest range standing", async () => {
    insertHomebrewItem(opened.homebrewDb, "helm", {
      name: "Helm of Devil's Sight",
      edition: "classic",
      reqAttune: true,
      senses: [{ darkvision: 120 }],
    });
    store(
      definitionWith({
        feats: [{ ref: BLIND_FIGHTING }],
        inventory: [{ ref: { homebrewId: "helm" }, equipped: true }],
      }),
    );
    expect((await derived()).senses.computed).toEqual([
      { name: "blindsight", range: 10, from: [BLIND_FIGHTING.name] },
      { name: "darkvision", range: 60, from: ["Elf (Wood)"] },
    ]);

    updateCharacterDefinition(
      opened.charactersDb,
      "1",
      definitionWith({
        inventory: [{ ref: { homebrewId: "helm" }, equipped: true, attuned: true }],
      }),
    );
    expect((await derived()).senses.computed).toEqual([
      { name: "darkvision", range: 120, from: ["Elf (Wood)", "Helm of Devil's Sight"] },
    ]);
  });

  it("names armor the character lacks proficiency with, stowed or worn, and what wearing it costs", async () => {
    const untrained = (equipped: boolean) =>
      definitionWith({
        proficiencies: {
          savingThrows: [],
          skills: [],
          armor: ["Shields"],
          weapons: [],
          tools: [],
          languages: [],
        },
        inventory: [
          { ref: PLATE, equipped },
          { ref: SHIELD, equipped: true },
        ],
      });
    store(untrained(false));
    const stowed = await derived();
    expect(stowed.unproficientItems).toEqual([{ entry: 0, requires: "Heavy armor" }]);
    expect(stowed.castingBlockedBy).toEqual([]);
    expect(stowed.armorClass.computed).toBe(14);

    updateCharacterDefinition(opened.charactersDb, "1", untrained(true));
    const worn = await derived();
    expect(worn.castingBlockedBy).toEqual([PLATE.name]);
    expect(itemEffects(worn).filter((effect) => effect.roll !== "skill")).toHaveLength(6);
  });

  it("marks Stealth and slows a wearer below the armor's Strength, counting a belt toward it, catalog or homebrew", async () => {
    insertHomebrewItem(opened.homebrewDb, "scale", {
      name: "Rattling Scale",
      edition: "classic",
      type: "MA",
      ac: 14,
      stealth: true,
      strength: 17,
    });
    const weak = { str: 12, dex: 14, con: 14, int: 12, wis: 10, cha: 8 };
    store(definitionWith({ abilityScores: weak, inventory: [{ ref: PLATE, equipped: true }] }));
    const plate = await derived();
    expect(plate.speed.computed.walk).toBe(25);
    expect(plate.speed.terms).toEqual([{ label: "Plate Armor: Strength 15 required", value: -10 }]);
    expect(itemEffects(plate)).toEqual([
      { source: PLATE.name, mode: "disadvantage", roll: "skill", target: "Stealth" },
    ]);

    updateCharacterDefinition(
      opened.charactersDb,
      "1",
      definitionWith({
        abilityScores: weak,
        inventory: [
          { ref: PLATE, equipped: true },
          { ref: HILL_BELT, equipped: true },
          { ref: { homebrewId: "scale" }, equipped: true },
        ],
      }),
    );
    const belted = await derived();
    expect(belted.speed.terms).toEqual([]);
    expect(itemEffects(belted).map((effect) => effect.source)).toEqual([
      PLATE.name,
      "Rattling Scale",
    ]);
  });

  it("reads a magic variant's effects through the mapping, not its base item's", async () => {
    store(
      definitionWith({
        inventory: [{ ref: LONGSWORD, variant: HOLY_AVENGER, equipped: true, attuned: true }],
      }),
    );
    expect(itemEffects(await derived())).toEqual([
      {
        source: "Holy Avenger Longsword",
        mode: "advantage",
        roll: "save",
        condition: "against spells and other magical effects",
      },
    ]);
  });

  it("leaves a score alone while the item granting it is not equipped", async () => {
    store(definitionWith({ inventory: [{ ref: HILL_BELT }] }));
    expect((await derived()).abilityScores.str.computed).toBe(16);
  });

  it("grants the resistance a Dragonborn picks, and offers the choice until one is picked", async () => {
    const dragonborn = (raceResistance?: string) =>
      definitionWith({
        race: { name: "Dragonborn", source: "PHB" },
        subrace: undefined,
        raceResistance,
      });

    store(dragonborn());
    expect((await derived()).defenses.computed).toMatchObject({
      resistances: [],
      resistanceChoice: {
        from: "Dragonborn",
        options: ["acid", "cold", "fire", "lightning", "poison"],
      },
    });

    updateCharacterDefinition(opened.charactersDb, "1", dragonborn("fire"));
    expect((await derived()).defenses.computed).toMatchObject({
      resistances: [{ name: "fire", from: ["Dragonborn"] }],
      resistanceChoice: null,
    });
  });

  it("reads an equipped item that resolves to nothing as unarmored", async () => {
    store(
      definitionWith({ inventory: [{ ref: { name: "Lost", source: "PHB" }, equipped: true }] }),
    );
    expect((await derived()).armorClass.computed).toBe(10 + 2);
  });

  it("422s a class that resolves to nothing, naming it", async () => {
    store(definitionWith({ levels: [{ class: { name: "Wizard", source: "PHB" } }] }));
    const res = await routes.request("/characters/1/derived");

    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ error: "No class Wizard (PHB)" });
  });

  it("422s a race that resolves to nothing", async () => {
    store(definitionWith({ subrace: { name: "Drow", source: "PHB" } }));
    const res = await routes.request("/characters/1/derived");

    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ error: "No race Drow (PHB)" });
  });

  it("reads a homebrew subrace's race from the race row, and 422s once the subrace is gone", async () => {
    insertHomebrewSubrace(opened.homebrewDb, "s", {
      name: "Moon",
      edition: "classic",
      parent: ELF,
    });
    store(definitionWith({ subrace: { homebrewId: "s" } }));
    expect((await derived()).speed.computed).toEqual({ walk: 30 });

    deleteHomebrewSubrace(opened.homebrewDb, "s");
    const res = await routes.request("/characters/1/derived");
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ error: "No race homebrew s" });
  });

  it("reads a field a homebrew subrace states over its race's", async () => {
    insertHomebrewSubrace(opened.homebrewDb, "s", {
      name: "Swift",
      edition: "classic",
      parent: ELF,
      speed: 40,
      darkvision: 60,
    });
    store(definitionWith({ subrace: { homebrewId: "s" } }));
    const swift = await derived();

    expect(swift.speed.computed).toEqual({ walk: 40 });
    expect(swift.senses.computed).toEqual([
      expect.objectContaining({ name: "darkvision", range: 60, from: ["Elf (Swift)"] }),
    ]);
  });

  it("reads a race taken with no subrace from the race row", async () => {
    store(definitionWith({ subrace: undefined }));
    expect((await derived()).speed.computed).toEqual({ walk: 30 });
  });

  it("422s a class whose hit die no rule recognizes", async () => {
    insertHomebrewClass(opened.homebrewDb, "c", {
      name: "Titan",
      edition: "classic",
      hd: { number: 1, faces: 20 },
    });
    store(definitionWith({ levels: [{ class: { homebrewId: "c" } }] }));
    const res = await routes.request("/characters/1/derived");

    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ error: "Class homebrew c has a d20 hit die" });
  });

  describe("a homebrew class cited by name and source", () => {
    const WARDEN = { class: { name: "warden", source: "HB" } };

    beforeEach(() => {
      for (const [edition, faces] of [
        ["one", 12],
        ["classic", 10],
      ] as const) {
        insertHomebrewClass(opened.homebrewDb, edition, {
          name: "Warden",
          edition,
          hd: { number: 1, faces },
          spellcastingAbility: "wis",
          casterProgression: "full",
        });
      }
    });

    it("derives as the class cited by id, adding no slot table to a multiclass", async () => {
      const paladin = [{ class: PALADIN }, { class: PALADIN }];
      store(definitionWith({ levels: [{ class: { homebrewId: "classic" } }, ...paladin] }));
      const byId = await derived();
      updateCharacterDefinition(
        opened.charactersDb,
        "1",
        definitionWith({ levels: [WARDEN, ...paladin] }),
      );
      const byName = await derived();

      expect(byName.hitDice).toEqual(byId.hitDice);
      expect(byName.hitPointMaximum).toEqual(byId.hitPointMaximum);
      expect(byName.spellcasting[0]).toEqual(expect.objectContaining({ ability: "wis" }));
      expect(byName.spellSlots).not.toEqual([]);
      expect(byName.spellSlots).toEqual(byId.spellSlots);
    });

    it("reads the row in the character's edition", async () => {
      store(definitionWith({ edition: "one", levels: [WARDEN] }));

      expect((await derived()).hitDice).toEqual([expect.objectContaining({ die: 12 })]);
    });
  });

  it("422s a homebrew class cited by a name no homebrew class holds, naming it", async () => {
    store(definitionWith({ levels: [{ class: { name: "Nobody", source: "HB" } }] }));
    const res = await routes.request("/characters/1/derived");

    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ error: "No class Nobody (HB)" });
  });

  it("422s a stored race row that states no size or speed, naming that row", async () => {
    opened.homebrewDb.$client
      .prepare("INSERT INTO homebrew_races (id, edition, name, json) VALUES (?, ?, ?, ?)")
      .run("r", "classic", "Wisp", JSON.stringify({ name: "Wisp", source: "HB" }));
    store(definitionWith({ race: { homebrewId: "r" }, subrace: undefined }));
    const res = await routes.request("/characters/1/derived");

    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ error: "Race homebrew r states no size or speed" });
  });

  it("takes the size a character picks from those its race offers", async () => {
    insertHomebrewRace(opened.homebrewDb, "r", {
      name: "Harengon",
      edition: "classic",
      size: ["S", "M"],
      speed: 30,
    });
    const harengon = { race: { homebrewId: "r" }, subrace: undefined } as const;
    store(definitionWith(harengon));
    expect((await derived()).size.computed).toBe("medium");
    updateCharacterDefinition(
      opened.charactersDb,
      "1",
      definitionWith({ ...harengon, size: "small" }),
    );
    expect((await derived()).size.computed).toBe("small");
  });

  describe("a homebrew class's resource tables", () => {
    const maximums = (values: Record<number, number>) =>
      Array.from({ length: 20 }, (_, index) => values[index + 1] ?? null);

    beforeEach(() => {
      insertHomebrewClass(opened.homebrewDb, "c", {
        name: "Monk",
        edition: "classic",
        hd: { number: 1, faces: 8 },
      });
      replaceHomebrewClassResources(opened.homebrewDb, "c", [
        { name: "Ki", maximums: maximums({ 2: 2, 3: 3, 5: 0 }) },
      ]);
    });

    const pools = async () =>
      (await derived()).classResources.map((pool) => [pool.key, pool.maximum?.computed ?? null]);
    const levels = (
      count: number,
      ref: CharacterDefinition["levels"][number]["class"] = { homebrewId: "c" },
    ) => Array.from({ length: count }, () => ({ class: ref }));

    it("lists each resource at the class level, and none where the level has no value", async () => {
      store(definitionWith({ levels: levels(1) }));
      expect(await pools()).toEqual([]);
      updateCharacterDefinition(opened.charactersDb, "1", definitionWith({ levels: levels(2) }));
      expect(await pools()).toEqual([["Ki", 2]]);
      updateCharacterDefinition(opened.charactersDb, "1", definitionWith({ levels: levels(4) }));
      expect(await pools()).toEqual([]);
      updateCharacterDefinition(opened.charactersDb, "1", definitionWith({ levels: levels(5) }));
      expect(await pools()).toEqual([]);
      updateCharacterDefinition(opened.charactersDb, "1", definitionWith({ levels: levels(3) }));
      expect(await pools()).toEqual([["Ki", 3]]);
    });

    it("carries the stored cadence and keeps a catalog-like name off the catalog rules", async () => {
      replaceHomebrewClassResources(opened.homebrewDb, "c", [
        { name: "Ki", resets: "short-rest", maximums: maximums({ 3: 3 }) },
        { name: "rages", resets: "none", maximums: maximums({ 3: 2 }) },
        { name: "Pact", maximums: maximums({ 3: 1 }) },
      ]);
      store(definitionWith({ levels: levels(3) }));
      expect((await derived()).classResources.map((pool) => [pool.key, pool.resets])).toEqual([
        ["Ki", "short"],
        ["Pact", null],
        ["rages", null],
      ]);
    });

    it("reads a class cited by name and source", async () => {
      store(definitionWith({ levels: levels(3, { name: "Monk", source: "HB" }) }));
      expect(await pools()).toEqual([["Ki", 3]]);
    });

    it("reads each class of a multiclass at its own level", async () => {
      store(definitionWith({ levels: [...levels(2), { class: BARBARIAN }, { class: BARBARIAN }] }));
      expect(await pools()).toEqual([
        ["Ki", 2],
        ["rages", 2],
      ]);
    });
  });

  it("resolves a homebrew class, race and item", async () => {
    insertHomebrewClass(opened.homebrewDb, "c", {
      name: "Hexblade",
      edition: "classic",
      hd: { number: 1, faces: 8 },
      spellcastingAbility: "cha",
    });
    insertHomebrewRace(opened.homebrewDb, "r", {
      name: "Sprite",
      edition: "classic",
      size: ["T"],
      speed: { walk: 10, fly: 40 },
    });
    insertHomebrewItem(opened.homebrewDb, "i", {
      name: "Bark Mail",
      edition: "classic",
      type: "MA",
      ac: 14,
    });
    store(
      definitionWith({
        levels: [{ class: { homebrewId: "c" } }],
        race: { homebrewId: "r" },
        subrace: undefined,
        inventory: [{ ref: { homebrewId: "i" }, equipped: true }],
      }),
    );
    const block = await derived();

    expect(block.hitPointMaximum.computed).toBe(8 + 2);
    expect(block.size.computed).toBe("tiny");
    expect(block.speed.computed).toEqual({ walk: 10, fly: 40 });
    expect(block.armorClass.computed).toBe(14 + 2);
    expect(block.spellcasting).toEqual([
      expect.objectContaining({ class: { homebrewId: "c" }, ability: "cha" }),
    ]);
  });
});
