import { describe, expect, it } from "vitest";
import {
  ammunitionTraitSchema,
  armorBurdenSchema,
  armorTraitSchema,
  attachedSpellCasts,
  attachedSpellsByDeityAlignmentSchema,
  attachedSpellsSchema,
  containerTraitSchema,
  type HomebrewItem,
  homebrewItemInputSchema,
  homebrewItemRecordSchema,
  homebrewItemSchema,
  itemRecordSchema,
  itemSpellDc,
  itemUpcastCharges,
  weaponTraitSchema,
} from "./index.ts";

const minimal = { name: "Sunblade", source: "Homebrew" };

describe("homebrewItemSchema", () => {
  it("accepts the minimal shape", () => {
    const parsed: HomebrewItem = homebrewItemSchema.parse(minimal);
    expect(parsed).toEqual(minimal);
  });

  it("keeps a field this schema does not model, such as weight or value", () => {
    const withUnmodeledFields = { ...minimal, weight: 3, value: 500, dmg1: "1d8" };
    expect(homebrewItemSchema.parse(withUnmodeledFields)).toEqual(withUnmodeledFields);
  });

  it("accepts reqAttune as a boolean", () => {
    expect(homebrewItemSchema.parse({ ...minimal, reqAttune: true }).reqAttune).toBe(true);
  });

  it("accepts reqAttune as a condition string", () => {
    const withCondition = { ...minimal, reqAttune: "by a spellcaster" };
    expect(homebrewItemSchema.parse(withCondition).reqAttune).toBe("by a spellcaster");
  });

  it("rejects a missing name, naming the failed field", () => {
    const result = homebrewItemSchema.safeParse({ source: "Homebrew" });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["name"]);
  });

  it("rejects an empty name rather than accepting a blank catalog key", () => {
    const result = homebrewItemSchema.safeParse({ name: "", source: "Homebrew" });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["name"]);
  });

  it("rejects reqAttune written as neither a flag nor a condition", () => {
    const result = homebrewItemSchema.safeParse({ ...minimal, reqAttune: 1 });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["reqAttune"]);
  });
});

describe("homebrewItemInputSchema", () => {
  it("accepts a name and an edition without a source", () => {
    const parsed = homebrewItemInputSchema.parse({ name: "Sunblade", edition: "one" });
    expect(parsed).toEqual({ name: "Sunblade", edition: "one" });
  });

  it("rejects an edition outside the two rulesets", () => {
    const result = homebrewItemInputSchema.safeParse({ name: "Sunblade", edition: "3.5" });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["edition"]);
  });
});

describe("homebrewItemRecordSchema", () => {
  it("accepts a stored row", () => {
    const record = {
      id: "1",
      name: "Sunblade",
      edition: "one",
      type: null,
      rarity: null,
      requiresAttunement: false,
      json: { name: "Sunblade", source: "HB" },
      createdAt: new Date(0).toISOString(),
    };
    expect(homebrewItemRecordSchema.parse(record)).toEqual(record);
  });
});

describe("itemRecordSchema", () => {
  it("accepts a catalog row, keyed by name and source rather than id", () => {
    const record = {
      name: "Longsword",
      source: "PHB",
      edition: "classic",
      kind: "baseitem",
      type: "M",
      rarity: null,
      requiresAttunement: false,
      json: { name: "Longsword", source: "PHB" },
    };
    expect(itemRecordSchema.parse(record)).toEqual(record);
  });
});

describe("armorBurdenSchema", () => {
  it("reads upstream's string Strength and its Stealth flag", () => {
    expect(armorBurdenSchema.parse({ type: "HA", stealth: true, strength: "15" })).toEqual({
      stealth: true,
      strength: 15,
    });
    expect(armorBurdenSchema.parse({ strength: "13" })).toEqual({
      stealth: false,
      strength: 13,
    });
  });

  it("reads a homebrew row's numeric Strength", () => {
    expect(armorBurdenSchema.parse({ strength: 13 })).toEqual({ stealth: false, strength: 13 });
  });

  it("is undefined for a row stating neither, or a malformed value", () => {
    expect(armorBurdenSchema.parse({ type: "LA", ac: 11 })).toBeUndefined();
    expect(armorBurdenSchema.parse({ stealth: false, strength: null })).toBeUndefined();
    expect(armorBurdenSchema.parse({ strength: "lots" })).toBeUndefined();
  });
});

describe("containerTraitSchema", () => {
  it("reads a weightless bag and sums its compartments", () => {
    expect(
      containerTraitSchema.parse({ containerCapacity: { weight: [20, 20, 80], weightless: true } }),
    ).toEqual({ weightless: true, weight: 120, items: {} });
  });

  it("sums the most of each named thing across compartments", () => {
    expect(
      containerTraitSchema.parse({
        containerCapacity: { item: [{ "Arrow|PHB": 60 }, { "arrow|phb": 20, "javelin|phb": 18 }] },
      }),
    ).toEqual({ weightless: false, items: { "arrow|phb": 80, "javelin|phb": 18 } });
  });

  it("is undefined for a row with no capacity, and drops a volume-only one to no limit", () => {
    expect(containerTraitSchema.parse({ weight: 5 })).toBeUndefined();
    expect(containerTraitSchema.parse({ containerCapacity: { volume: [4] } })).toEqual({
      weightless: false,
      items: {},
    });
  });
});

describe("armorTraitSchema", () => {
  it("reads a 2024 row's category from the code before the source suffix", () => {
    expect(armorTraitSchema.parse({ type: "HA|XPHB", ac: 18 })).toEqual({
      category: "heavy",
      armorClass: 18,
    });
  });

  it("adds a magic item's own bonus to its printed armor class", () => {
    expect(armorTraitSchema.parse({ type: "HA", ac: 18, bonusAc: "+2" })).toEqual({
      category: "heavy",
      armorClass: 20,
    });
  });

  it("reads a shield", () => {
    expect(armorTraitSchema.parse({ type: "S", ac: 2 })).toEqual({
      category: "shield",
      armorClass: 2,
    });
  });

  it("is undefined for an item that is not armor, or armor stating no ac", () => {
    expect(armorTraitSchema.parse({ type: "M", ac: 3 })).toBeUndefined();
    expect(armorTraitSchema.parse({ type: "HA" })).toBeUndefined();
    expect(armorTraitSchema.parse({})).toBeUndefined();
  });
});

describe("weaponTraitSchema", () => {
  const noBonus = { attack: 0, damage: 0 };

  it("reads the category and spells out the damage type", () => {
    expect(
      weaponTraitSchema.parse({ weaponCategory: "martial", dmg1: "1d8", dmgType: "S" }),
    ).toEqual({
      category: "martial",
      damage: { dice: "1d8", type: "slashing" },
      kind: "melee",
      bonus: noBonus,
    });
  });

  it("reads the mastery references a row states, and none from a malformed list", () => {
    expect(
      weaponTraitSchema.parse({ weaponCategory: "martial", mastery: ["Topple|XPHB"] }),
    ).toMatchObject({ mastery: ["Topple|XPHB"] });
    expect(weaponTraitSchema.parse({ weaponCategory: "martial", mastery: [] })).not.toHaveProperty(
      "mastery",
    );
    expect(
      weaponTraitSchema.parse({ weaponCategory: "martial", mastery: "Topple" }),
    ).not.toHaveProperty("mastery");
  });

  it("reads the range, the ammunition type and the reload, and none from a malformed value", () => {
    expect(
      weaponTraitSchema.parse({
        weaponCategory: "martial",
        range: "50/150",
        ammoType: "Modern Bullet",
        reload: 15,
      }),
    ).toMatchObject({ range: { normal: 50, long: 150 }, ammoType: "modern bullet", reload: 15 });
    const malformed = weaponTraitSchema.parse({
      weaponCategory: "martial",
      range: "far",
      reload: 0,
    });
    expect(malformed).not.toHaveProperty("range");
    expect(malformed).not.toHaveProperty("reload");
    expect(malformed).not.toHaveProperty("ammoType");
  });

  it("keeps a code it does not know, and a die with no type", () => {
    expect(weaponTraitSchema.parse({ dmg1: "1d6", dmgType: "Z" })).toMatchObject({
      category: null,
      damage: { dice: "1d6", type: "Z" },
    });
    expect(weaponTraitSchema.parse({ weaponCategory: "simple" })).toMatchObject({
      category: "simple",
      damage: null,
    });
  });

  it("reads what an attack needs off a versatile weapon, as Longsword (XPHB) writes it", () => {
    expect(
      weaponTraitSchema.parse({
        type: "M|XPHB",
        weaponCategory: "martial",
        property: ["V|XPHB"],
        dmg1: "1d8",
        dmg2: "1d10",
        dmgType: "S",
      }),
    ).toMatchObject({ kind: "melee", properties: ["V|XPHB"], versatileDamage: "1d10" });
  });

  it("reads a ranged weapon off its type code alone", () => {
    expect(weaponTraitSchema.parse({ type: "R|XPHB", dmg1: "1d6" })?.kind).toBe("ranged");
    expect(weaponTraitSchema.parse({ type: "SCF", dmg1: "1d6" })?.kind).toBe("melee");
  });

  it("names the weapon a named magic item is built on, as Dagger of Venom (DMG) states it", () => {
    expect(weaponTraitSchema.parse({ dmg1: "1d4", baseItem: "dagger|phb" })?.baseName).toBe(
      "dagger",
    );
    expect(weaponTraitSchema.parse({ dmg1: "1d4" })).not.toHaveProperty("baseName");
  });

  it("names a staff a quarterstaff, as Staff of Power (DMG) states no base item", () => {
    expect(
      weaponTraitSchema.parse({ weaponCategory: "simple", staff: true, dmg1: "1d6" })?.baseName,
    ).toBe("quarterstaff");
  });

  it("sums a magic weapon's bonus into each roll it names", () => {
    expect(
      weaponTraitSchema.parse({ dmg1: "1d8", bonusWeapon: "+1", bonusWeaponAttack: "+2" })?.bonus,
    ).toEqual({ attack: 3, damage: 1 });
    expect(weaponTraitSchema.parse({ dmg1: "1d8", bonusWeaponDamage: "+2" })?.bonus).toEqual({
      attack: 0,
      damage: 2,
    });
  });

  it("degrades a malformed bonus or property list to none rather than dropping the weapon", () => {
    expect(
      weaponTraitSchema.parse({ dmg1: "1d8", bonusWeapon: "one", property: "F" }),
    ).toMatchObject({ bonus: noBonus, damage: { dice: "1d8" } });
  });

  it("is undefined for an item that states neither", () => {
    expect(weaponTraitSchema.parse({ type: "G" })).toBeUndefined();
  });
});

describe("ammunitionTraitSchema", () => {
  it("reads a pack's contents, lowercased, and leaves loose ammunition to name itself", () => {
    expect(
      ammunitionTraitSchema.parse({
        type: "A",
        packContents: [{ item: "Arrow|PHB", quantity: 20 }],
      }),
    ).toEqual({ contents: [{ uid: "arrow|phb", count: 20 }] });
    expect(ammunitionTraitSchema.parse({ type: "AF|DMG" })).toEqual({ contents: undefined });
  });

  it("reads nothing from a row that is not ammunition", () => {
    expect(ammunitionTraitSchema.parse({ type: "M" })).toBeUndefined();
    expect(ammunitionTraitSchema.parse({})).toBeUndefined();
  });
});

describe("attachedSpellsSchema", () => {
  const spellsOf = (attachedSpells: unknown) => attachedSpellsSchema.parse({ attachedSpells });

  it("reads a bare list of names", () => {
    expect(spellsOf(["Enlarge/Reduce", "feather fall"])).toEqual([
      { name: "enlarge/reduce" },
      { name: "feather fall" },
    ]);
  });

  it("reads every frequency group and the keys under it, and not the casting ability", () => {
    expect(
      spellsOf({
        will: ["mage hand"],
        daily: { "1": ["bigby's hand#9"], "1e": ["conjure elemental"] },
        charges: { "3": ["shatter"] },
        limited: { "1": ["gate"] },
        rest: { "1e": ["meld into stone"] },
        ritual: ["detect evil and good"],
        other: ["teleport|xphb"],
        ability: "int",
      }),
    ).toEqual([
      { name: "mage hand" },
      { name: "bigby's hand" },
      { name: "conjure elemental" },
      { name: "shatter" },
      { name: "gate" },
      { name: "meld into stone" },
      { name: "detect evil and good" },
      { name: "teleport", source: "xphb" },
    ]);
  });

  it("lists a spell once per name and source", () => {
    expect(spellsOf({ will: ["mage hand"], other: ["Mage Hand", "mage hand|phb"] })).toEqual([
      { name: "mage hand" },
      { name: "mage hand", source: "phb" },
    ]);
  });

  it("reads nothing from an absent, malformed or empty field", () => {
    expect(attachedSpellsSchema.parse({})).toBeUndefined();
    expect(spellsOf("fireball")).toBeUndefined();
    expect(spellsOf({ ability: "cha" })).toBeUndefined();
    expect(spellsOf([])).toBeUndefined();
  });
});

describe("attachedSpellsByDeityAlignmentSchema", () => {
  const read = (attachedSpellsByDeityAlignment: unknown) =>
    attachedSpellsByDeityAlignmentSchema.parse({ attachedSpellsByDeityAlignment });

  it("keys the spells by alignment code however the entry spells the alignment", () => {
    expect(
      read({ "Lawful Good": ["shield"], LG: ["bless|phb"], "true neutral": ["light"] }),
    ).toEqual({
      LG: [{ name: "shield" }, { name: "bless", source: "phb" }],
      N: [{ name: "light" }],
    });
  });

  it("drops a key naming no alignment, and reads nothing from an absent or malformed field", () => {
    expect(read({ Unaligned: ["shield"] })).toBeUndefined();
    expect(read("shield")).toBeUndefined();
    expect(attachedSpellsByDeityAlignmentSchema.parse({})).toBeUndefined();
  });
});

describe("attachedSpellCasts", () => {
  it("reads a bare list as free casts, `name#level` at that level", () => {
    expect(attachedSpellCasts({ attachedSpells: ["Fireball|XPHB#5", "haste"] })).toEqual([
      { name: "fireball", source: "xphb", level: 5, spend: { kind: "free" } },
      { name: "haste", spend: { kind: "free" } },
    ]);
  });

  it("reads the charges a cast spends from its key, and at will as free", () => {
    expect(
      attachedSpellCasts({
        attachedSpells: { charges: { "1": ["burning hands"], "3": ["fireball"] }, will: ["light"] },
      }),
    ).toEqual([
      { name: "burning hands", spend: { kind: "charges", cost: 1 } },
      { name: "fireball", spend: { kind: "charges", cost: 3 } },
      { name: "light", spend: { kind: "free" } },
    ]);
  });

  it("shares a count among the spells under one key, and gives each its own under `e`", () => {
    const shared = attachedSpellCasts({
      name: "Cape",
      attachedSpells: { daily: { "1": ["a", "b"] }, rest: { "1e": ["c"] } },
    });
    expect(shared.map(({ spend }) => spend)).toEqual([
      { kind: "uses", key: "Cape|daily|1", count: 1, reset: "long" },
      { kind: "uses", key: "Cape|daily|1", count: 1, reset: "long" },
      { kind: "uses", key: "Cape|rest|1e|c", count: 1, reset: "short" },
    ]);
  });

  it("leaves out the casting ability and what names no spell", () => {
    expect(attachedSpellCasts({ attachedSpells: { ability: "int", will: [] } })).toEqual([]);
    expect(attachedSpellCasts({})).toEqual([]);
  });
});

describe("itemSpellDc", () => {
  it("reads the one save DC an item prints", () => {
    expect(itemSpellDc({ entries: ["(save {@dc 15})", "again {@dc 15}"] })).toBe(15);
  });

  it("names none where it prints none or several", () => {
    expect(itemSpellDc({ entries: ["your spell save DC"] })).toBeUndefined();
    expect(itemSpellDc({ entries: ["{@dc 13} and {@dc 15}"] })).toBeUndefined();
  });
});

describe("itemUpcastCharges", () => {
  it("reads the rule that a charge past the first raises the level, and the cap the item prints", () => {
    const capped = [
      "you can expend no more than 3 charges to cast it. You can increase the spell's level by 1 for each additional charge you expend.",
    ];
    expect(itemUpcastCharges({ entries: capped })).toEqual({ cap: 3 });
    expect(
      itemUpcastCharges({
        entries: [
          "You can increase the spell slot level by one for each additional charge you expend.",
        ],
      }),
    ).toEqual({ cap: null });
  });

  it("is undefined for an item that prints no such rule", () => {
    expect(itemUpcastCharges({ entries: ["It has 3 charges."] })).toBeUndefined();
  });
});
