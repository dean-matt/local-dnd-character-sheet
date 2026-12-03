import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CharacterInventory } from "@dnd/catalog";
import { type CharacterDefinition, characterDefinitionSchema } from "@dnd/character";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { insertCharacter } from "../db/queries/characters.ts";
import { publishDerivedFixture } from "../db/queries/contentFixture.ts";
import { insertHomebrewItem, updateHomebrewItem } from "../db/queries/homebrew.ts";
import { openTestDatabases } from "../db/testDatabases.ts";
import { characterInventoryRoutes } from "./character-inventory.ts";

const LONGSWORD = { name: "Longsword", source: "PHB" };
const NET = { name: "Net", source: "PHB" };
const PLUS_ONE = { name: "+1 Weapon", source: "DMG" };
const CLOAK = { name: "Cloak of Protection", source: "DMG" };
const CHAIN_MAIL = { name: "Chain Mail", source: "XPHB" };
const GOLD_BAR = { name: "Gold Bar", source: "XDMG" };
const HEALING_2014 = { name: "Potion of Greater Healing", source: "DMG" };
const HEALING_2024 = { name: "Potion of Greater Healing", source: "XDMG" };
const SCROLL_2024 = { name: "Spell Scroll (Level 3)", source: "XDMG" };
const SCROLL_CANTRIP_2024 = { name: "Spell Scroll (Cantrip)", source: "XDMG" };
const ORB = { name: "Orb of Dragonkind", source: "DMG" };
const HALF_PLATE = { name: "Half Plate Armor", source: "XPHB" };
const MIND_CARAPACE = { name: "Mind Carapace Armor", source: "VGM" };
const MAP = { name: "Map of Nowhere", source: "DMG" };
const DECK = { name: "Deck of Many Things", source: "DMG" };
const TOME = { name: "Tome of Tongues", source: "DMG" };
const WAND = { name: "Wand of Magic Missiles", source: "DMG" };
const GAUNTLETS = { name: "Gauntlets of Ogre Power", source: "DMG" };
const BOOTS = { name: "Winged Boots", source: "DMG" };
const BELT = { name: "Belt of Giant Strength", source: "DMG" };
const KEEN = { name: "Keen Blade", source: "DMG" };
const SURGE = { name: "Bracers of Respite", source: "DMG" };
const FOCUS = { name: "Focus Band", source: "DMG" };
const BEADS = { name: "Prayer Beads", source: "DMG" };

const row = (
  ref: { name: string; source: string },
  kind: string,
  json: object,
  columns: { rarity?: string; requires_attunement?: 0 | 1; edition?: string } = {},
) => ({
  ...ref,
  edition: columns.edition ?? "classic",
  kind,
  type: null,
  rarity: columns.rarity ?? null,
  requires_attunement: columns.requires_attunement ?? 0,
  json: JSON.stringify({ ...ref, ...json }),
});

const withInventory = (inventory: object[]): CharacterDefinition =>
  characterDefinitionSchema.parse({
    name: "Vex",
    edition: "classic",
    levels: [{ class: { name: "Fighter", source: "PHB" } }],
    race: { name: "Elf", source: "PHB" },
    background: { name: "Soldier", source: "PHB" },
    abilityScores: { str: 16, dex: 14, con: 14, int: 12, wis: 10, cha: 8 },
    proficiencies: {
      savingThrows: [],
      skills: [],
      armor: [],
      weapons: [],
      tools: [],
      languages: [],
    },
    inventory,
    spells: [],
  });

describe("characterInventoryRoutes", () => {
  let dataDir: string;
  let opened: ReturnType<typeof openTestDatabases>;
  let routes: ReturnType<typeof characterInventoryRoutes>;

  const store = (definition: CharacterDefinition) =>
    insertCharacter(opened.charactersDb, { id: "1", definition });

  const items = async (): Promise<CharacterInventory["items"]> => {
    const res = await routes.request("/characters/1/inventory");
    expect(res.status).toBe(200);
    return (await res.json()).items;
  };

  beforeAll(() => {
    dataDir = mkdtempSync(join(tmpdir(), "character-inventory-"));
    const itemType = (name: string, label: string, source = "PHB") => ({
      kind: "itemType",
      name,
      source,
      edition: source === "PHB" ? "classic" : "one",
      json: JSON.stringify({ name: label, abbreviation: name }),
    });
    const items = [
      row(LONGSWORD, "baseitem", {
        type: "M",
        weapon: true,
        weaponCategory: "martial",
        dmg1: "1d8",
        dmgType: "S",
        value: 1500,
        weight: 3,
        entries: ["A {@b sharp} blade."],
      }),
      row(NET, "baseitem", { weapon: true, net: true, weight: 3 }),
      row(CHAIN_MAIL, "baseitem", { type: "HA|XPHB", armor: true, ac: 16, value: 7500 }),
      row(HALF_PLATE, "baseitem", { type: "MA|XPHB", armor: true, ac: 15, weight: 40 }),
      row(MIND_CARAPACE, "magicvariant", {
        requires: [{ type: "HA|XPHB" }],
        inherits: { nameSuffix: " of Mind Carapace", source: "VGM", rarity: "uncommon" },
      }),
      row(GOLD_BAR, "item", { type: "TB" }),
      row(PLUS_ONE, "magicvariant", {
        requires: [{ weapon: true }],
        excludes: { net: true },
        inherits: {
          namePrefix: "+1 ",
          source: "DMG",
          rarity: "uncommon",
          bonusWeapon: "+1",
          entries: ["A +1 bonus to attack and damage rolls."],
          classFeatures: ["replicate magic item|artificer|efa|2|efa"],
        },
      }),
      row(
        CLOAK,
        "item",
        { reqAttune: true, bonusAc: "+1", bonusSavingThrow: "+1", entries: ["A +1 bonus to AC."] },
        { rarity: "uncommon", requires_attunement: 1 },
      ),
      row(HEALING_2014, "item", { type: "P" }, { rarity: "rare" }),
      row(HEALING_2024, "item", { type: "P|XPHB" }, { rarity: "rare", edition: "one" }),
      row(SCROLL_2024, "item", { type: "SC|XPHB" }, { rarity: "uncommon", edition: "one" }),
      row(
        SCROLL_CANTRIP_2024,
        "item",
        { type: "SC|XPHB", value: 3000 },
        { rarity: "common", edition: "one" },
      ),
      row(ORB, "item", { type: "OTH" }, { rarity: "artifact" }),
      row(MAP, "item", {}, { rarity: "varies" }),
      row(DECK, "item", { ability: { from: ["str", "dex"], count: 2, amount: 2 } }),
      row(TOME, "item", { grantsProficiency: true, grantsLanguage: true }),
      row(GAUNTLETS, "item", { ability: { static: { str: 19 } } }),
      row(BOOTS, "item", { ability: { con: 2 }, modifySpeed: { equal: { fly: "walk" } } }),
      row(BELT, "item", { ability: { str: 4 } }),
      row(KEEN, "item", { critThreshold: 19 }),
      row(SURGE, "item", {
        resourceBonus: { resource: "Second Wind", amount: 1, class: "Fighter" },
      }),
      row(BEADS, "item", { resourceBonus: { resource: "Ki", amount: 2, class: "Monk" } }),
      row(FOCUS, "item", { resourceBonus: { resource: "Ki", amount: 2, class: "Fighter" } }),
      row(WAND, "item", { charges: 7, recharge: "dawn", rechargeAmount: "{@dice 1d6 + 1}" }),
    ];
    publishDerivedFixture(dataDir, {
      items,
      classResources: [
        {
          class_name: "Fighter",
          class_source: "PHB",
          level: 1,
          resource_key: "second_wind",
          value: "1",
        },
      ],
      // Labels upstream never wrote, differing by source so a test sees which row answered.
      lookups: [
        itemType("M", "Melee Weapon"),
        itemType("M", "Melee Weapon (2024)", "XPHB"),
        itemType("HA", "Heavy Armor"),
        itemType("HA", "Heavy Armor (2024)", "XPHB"),
        itemType("TB", "Trade Bar (XPHB)", "XPHB"),
        itemType("TB", "Trade Bar (XDMG)", "XDMG"),
      ],
    });
  });

  afterAll(() => {
    rmSync(dataDir, { recursive: true, force: true });
  });

  beforeEach(() => {
    opened = openTestDatabases();
    routes = characterInventoryRoutes(opened.charactersDb, dataDir, opened.homebrewDb);
  });

  afterEach(() => {
    opened.charactersDb.$client.close();
    opened.homebrewDb.$client.close();
  });

  it("404s an id that names no character", async () => {
    const res = await routes.request("/characters/nobody/inventory");
    expect(res.status).toBe(404);
  });

  it("resolves a catalog item with its flags, weight and text", async () => {
    store(withInventory([{ ref: CLOAK, equipped: true, attuned: true }, { ref: LONGSWORD }]));
    expect(await items()).toEqual([
      {
        resolved: true,
        ...CLOAK,
        quantity: 1,
        carried: true,
        equipped: true,
        attuned: true,
        type: null,
        rarity: "uncommon",
        requiresAttunement: true,
        weight: null,
        value: null,
        estimate: {
          kind: "range",
          table: "Magic Item Rarity",
          min: 10100,
          max: 50000,
        },
        weapon: null,
        armor: null,
        offers: { abilities: null, proficiency: false, language: false },
        grants: {
          bonuses: [1],
          abilities: { static: {}, bonus: {} },
          critThreshold: null,
          resource: null,
          speed: false,
        },
        charges: null,
        entries: ["A +1 bonus to AC."],
      },
      expect.objectContaining({ name: "Longsword", weight: 3, attuned: false }),
    ]);
  });

  it("carries an item's printed charges, an override of the maximum and the entry's id", async () => {
    store(
      withInventory([
        { ref: WAND, id: "first" },
        { ref: WAND, chargesMax: 10 },
        { ref: LONGSWORD },
      ]),
    );
    const [first, second, sword] = await items();
    expect(first).toMatchObject({
      id: "first",
      charges: {
        max: 7,
        printedMax: 7,
        recharge: "dawn",
        regains: { kind: "roll", notation: "1d6 + 1" },
      },
    });
    expect(second).toMatchObject({ charges: { max: 10, printedMax: 7 } });
    expect(sword).toMatchObject({ charges: null });
  });

  it("carries a weapon's and an armor's printed numbers, and names the item's type from its source", async () => {
    store(withInventory([{ ref: LONGSWORD }, { ref: CHAIN_MAIL }]));
    const [sword, mail] = await items();
    expect(sword).toMatchObject({
      type: { abbreviation: "M", name: "Melee Weapon" },
      value: 1500,
      weapon: {
        category: "martial",
        damage: { dice: "1d8", type: "slashing" },
        bonus: { attack: 0, damage: 0 },
      },
      armor: null,
    });
    expect(mail).toMatchObject({
      type: { abbreviation: "HA", name: "Heavy Armor (2024)" },
      value: 7500,
      weapon: null,
      armor: { category: "heavy", armorClass: 16 },
    });
  });

  it("names the picks an item offers the wearer, and none for an item that offers none", async () => {
    store(withInventory([{ ref: DECK }, { ref: TOME }, { ref: LONGSWORD }]));
    const [deck, tome, sword] = await items();
    expect(deck).toMatchObject({
      offers: {
        abilities: { from: ["str", "dex"], count: 2 },
        proficiency: false,
        language: false,
      },
    });
    expect(tome).toMatchObject({
      offers: { abilities: null, proficiency: true, language: true },
    });
    expect(sword).toMatchObject({
      offers: { abilities: null, proficiency: false, language: false },
    });
  });

  it("names the numbers an item changes while worn, and none for an item that changes none", async () => {
    store(withInventory([{ ref: GAUNTLETS }, { ref: BOOTS }, { ref: CHAIN_MAIL }]));
    const [gauntlets, boots, mail] = await items();
    expect(gauntlets).toMatchObject({
      grants: { bonuses: [], abilities: { static: { str: 19 }, bonus: {} }, speed: false },
    });
    expect(boots).toMatchObject({
      grants: { bonuses: [], abilities: { static: {}, bonus: { con: 2 } }, speed: true },
    });
    expect(mail).toMatchObject({
      grants: {
        bonuses: [],
        abilities: { static: {}, bonus: {} },
        critThreshold: null,
        resource: null,
        speed: false,
      },
    });
  });

  it("drops a set score the wearer already reaches, and applies the wearer's picks", async () => {
    store(
      withInventory([
        { ref: GAUNTLETS, equipped: true },
        { ref: BELT, equipped: true },
        { ref: DECK, abilityPicks: ["dex"] },
      ]),
    );
    const [gauntlets, , deck] = await items();
    expect(gauntlets).toMatchObject({ grants: { abilities: { static: {}, bonus: {} } } });
    expect(deck).toMatchObject({ grants: { abilities: { static: {}, bonus: { dex: 2 } } } });
  });

  it("names a critical threshold, and a resource bonus only for a pool the wearer's class table prints", async () => {
    store(withInventory([{ ref: KEEN }, { ref: SURGE }, { ref: BEADS }, { ref: FOCUS }]));
    const [keen, surge, beads, focus] = await items();
    expect(keen).toMatchObject({ grants: { critThreshold: 19, resource: null } });
    expect(surge).toMatchObject({
      grants: { critThreshold: null, resource: { name: "Second Wind", amount: 1 } },
    });
    expect(beads).toMatchObject({ grants: { resource: null } });
    expect(focus).toMatchObject({ grants: { resource: null } });
  });

  it("estimates a magic item's price from its rarity, halving a consumable", async () => {
    store(withInventory([{ ref: HEALING_2014 }, { ref: HEALING_2024 }]));
    const [classic, one] = await items();
    expect(classic).toMatchObject({
      value: null,
      estimate: { kind: "range", table: "Magic Item Rarity", min: 25050, max: 250000 },
    });
    expect(one).toMatchObject({
      value: null,
      estimate: { kind: "amount", table: "Magic Item Rarities and Values", copper: 200000 },
    });
  });

  it("prices a 2024 Spell Scroll at double its scribing cost, and leaves a printed price alone", async () => {
    store(withInventory([{ ref: SCROLL_2024 }, { ref: SCROLL_CANTRIP_2024 }]));
    const [level3, cantrip] = await items();
    expect(level3).toMatchObject({
      value: null,
      estimate: { kind: "amount", table: "Spell Scroll Costs", copper: 30000 },
    });
    expect(cantrip).toMatchObject({ value: 3000, estimate: null });
  });

  it("calls an artifact priceless and leaves an item whose rarity varies unpriced", async () => {
    store(withInventory([{ ref: ORB }, { ref: MAP }]));
    const [orb, map] = await items();
    expect(orb).toMatchObject({ estimate: { kind: "priceless" } });
    expect(map).toMatchObject({ value: null, estimate: null });
  });

  it("estimates a homebrew item by its own edition", async () => {
    insertHomebrewItem(opened.homebrewDb, "i", {
      name: "Sunfire Blade",
      edition: "one",
      rarity: "rare",
    });
    store(withInventory([{ ref: { homebrewId: "i" } }]));
    const [blade] = await items();
    expect(blade).toMatchObject({
      estimate: { kind: "amount", table: "Magic Item Rarities and Values", copper: 400000 },
    });
  });

  it("names a bare type with no classic row from the first source", async () => {
    store(withInventory([{ ref: GOLD_BAR }]));
    const [bar] = await items();
    expect(bar).toMatchObject({ type: { abbreviation: "TB", name: "Trade Bar (XDMG)" } });
  });

  it("names a magic variant the way its expansion does, not by joining two names", async () => {
    store(withInventory([{ ref: LONGSWORD, variant: PLUS_ONE, quantity: 2 }]));
    const [sword] = await items();
    expect(sword).toMatchObject({
      resolved: true,
      name: "+1 Longsword",
      source: "DMG",
      quantity: 2,
      type: { abbreviation: "M", name: "Melee Weapon" },
      rarity: "uncommon",
      weight: 3,
      weapon: {
        category: "martial",
        damage: { dice: "1d8", type: "slashing" },
        bonus: { attack: 1, damage: 1 },
      },
    });
  });

  it("notes on a variant's item what an Artificer replicates it with, after its text", async () => {
    store(withInventory([{ ref: LONGSWORD, variant: PLUS_ONE }, { ref: CLOAK }]));
    const [sword, cloak] = await items();
    expect(sword).toMatchObject({
      entries: [
        "A +1 bonus to attack and damage rolls.",
        "A {@b sharp} blade.",
        "An Artificer can replicate this item with {@classFeature replicate magic item|artificer|efa|2|efa|Replicate Magic Item}.",
      ],
    });
    expect(cloak).toMatchObject({ entries: ["A +1 bonus to AC."] });
  });

  it("lists a variant its base item refuses as unresolved, naming both", async () => {
    store(withInventory([{ ref: NET, variant: PLUS_ONE }]));
    expect(await items()).toEqual([
      {
        resolved: false,
        ...NET,
        variant: PLUS_ONE,
        quantity: 1,
        carried: true,
        equipped: false,
        attuned: false,
      },
    ]);
  });

  it("expands a refused pair the entry overrides, and only that entry", async () => {
    store(
      withInventory([
        { ref: HALF_PLATE, variant: MIND_CARAPACE, variantOverride: { code: "requirements" } },
        { ref: HALF_PLATE, variant: MIND_CARAPACE },
      ]),
    );
    const [overridden, printed] = await items();
    expect(overridden).toMatchObject({
      resolved: true,
      name: "Half Plate Armor of Mind Carapace",
      weight: 40,
      armor: { category: "medium", armorClass: 15 },
      overridden:
        "Half Plate Armor cannot take Mind Carapace Armor. This base item does not meet the variant's requirements.",
    });
    expect(printed).toMatchObject({ resolved: false, variant: MIND_CARAPACE });
  });

  it("shows the text an older entry saved as its override reason", async () => {
    const reason = "Half Plate Armor cannot take Mind Carapace Armor. Saved before codes.";
    store(withInventory([{ ref: HALF_PLATE, variant: MIND_CARAPACE, variantOverride: reason }]));
    const [overridden] = await items();
    expect(overridden).toMatchObject({ overridden: reason });
  });

  it("resolves a homebrew item with no source, and keeps a missing one listed", async () => {
    insertHomebrewItem(opened.homebrewDb, "i", {
      name: "Lucky Coin",
      edition: "classic",
      weight: 0.02,
      entries: ["Warm to the touch."],
    });
    store(
      withInventory([
        { ref: { homebrewId: "i" } },
        { ref: { homebrewId: "gone" } },
        { ref: { name: "Lost", source: "PHB" }, carried: false },
      ]),
    );
    const [coin, gone, lost] = await items();

    expect(coin).toMatchObject({ resolved: true, name: "Lucky Coin", weight: 0.02, type: null });
    expect(coin).toMatchObject({ homebrewId: "i" });
    expect(coin).not.toHaveProperty("source");
    expect(gone).toEqual(
      expect.objectContaining({ resolved: false, name: "Homebrew", homebrewId: "gone" }),
    );
    expect(gone).not.toHaveProperty("source");
    expect(lost).toEqual(
      expect.objectContaining({ resolved: false, name: "Lost", source: "PHB", carried: false }),
    );
    expect(lost).not.toHaveProperty("homebrewId");
  });

  it("keeps holding a homebrew item through a rename, since it holds the id", async () => {
    insertHomebrewItem(opened.homebrewDb, "i", { name: "Lucky Coin", edition: "classic" });
    store(withInventory([{ ref: { homebrewId: "i" } }]));

    updateHomebrewItem(opened.homebrewDb, "i", { name: "Cursed Coin", edition: "classic" });

    expect(await items()).toEqual([
      expect.objectContaining({ resolved: true, name: "Cursed Coin", homebrewId: "i" }),
    ]);
  });
});
