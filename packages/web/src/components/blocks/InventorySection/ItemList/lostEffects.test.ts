import type { SheetItem } from "@dnd/catalog";
import { describe, expect, it } from "vitest";
import { lostEffects } from "./lostEffects.ts";

type ResolvedItem = Extract<SheetItem, { resolved: true }>;

const none: ResolvedItem["grants"] = {
  bonuses: [],
  abilities: { static: {}, bonus: {} },
  critThreshold: null,
  resource: null,
  speed: false,
};

const item = (fields: Partial<ResolvedItem>): ResolvedItem => ({
  resolved: true,
  name: "Item",
  quantity: 1,
  carried: true,
  equipped: true,
  attuned: false,
  type: null,
  rarity: null,
  requiresAttunement: false,
  weight: null,
  value: null,
  estimate: null,
  weapon: null,
  armor: null,
  offers: { abilities: null, proficiency: false, language: false },
  grants: none,
  charges: null,
  entries: [],
  ...fields,
});

describe("lostEffects", () => {
  it("names a set score and a raised one", () => {
    const gauntlets = item({
      grants: { ...none, abilities: { static: { str: 19 }, bonus: { con: 2 } } },
    });
    expect(lostEffects(gauntlets)).toBe("; its Strength 19 and +2 Constitution are off");
  });

  it("names a speed, a critical threshold and a resource", () => {
    const boots = item({
      grants: { ...none, speed: true, critThreshold: 19, resource: { name: "Ki", amount: 2 } },
    });
    expect(lostEffects(boots)).toBe("; its critical hit on 19, +2 Ki, and speed are off");
  });

  it("names nothing for an item not attuned where it must be", () => {
    const cloak = item({
      requiresAttunement: true,
      grants: { ...none, bonuses: [1], speed: true },
    });
    expect(lostEffects(cloak)).toBe("");
  });

  it("names equipped armor's AC whether or not it is attuned", () => {
    const armor = item({
      requiresAttunement: true,
      armor: { category: "medium", armorClass: 14 },
      grants: { ...none, bonuses: [1] },
    });
    expect(lostEffects(armor)).toBe("; its AC is off");
  });

  it("names a carried weapon's own bonus though it is not equipped", () => {
    const sword = item({
      equipped: false,
      weapon: { category: "martial", damage: null, bonus: { attack: 1, damage: 1 } },
    });
    expect(lostEffects(sword)).toBe("; its +1 is off");
  });
});
