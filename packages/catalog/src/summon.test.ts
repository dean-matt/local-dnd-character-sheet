import { describe, expect, it } from "vitest";
import { summonEntries } from "./index.ts";

// Every field but the prose is upstream's own, at the pinned tag: the prose is WotC's.
const STEEL_DEFENDER_TCE = {
  name: "Steel Defender",
  source: "TCE",
  size: ["M"],
  type: "construct",
  ac: [{ ac: 15, from: ["natural armor"] }],
  hp: { special: "Grows with your level." },
  speed: { walk: 40 },
  str: 14,
  dex: 12,
  con: 14,
  int: 4,
  wis: 10,
  cha: 6,
  save: { dex: "+1 plus PB", con: "+2 plus PB" },
  skill: { athletics: "+2 plus PB", perception: "+0 plus PB × 2" },
  senses: ["darkvision 60 ft."],
  passive: "10 + (PB × 2)",
  action: [
    {
      name: "Force-Empowered Rend",
      entries: ["{@atk mw} {@hitYourSpellAttack} to hit. {@h}{@damage 1d8 + PB} force damage."],
    },
    { name: "Repair (3/Day)", entries: ["Restores {@dice 2d8 + PB} hit points."] },
  ],
};

const BEAST_OF_THE_LAND_TCE = {
  name: "Beast of the Land",
  source: "TCE",
  ac: [{ special: "13 + PB (natural armor)" }],
  hp: { special: "Grows with your level." },
  action: [{ name: "Maul", entries: ["{@h}{@damage 1d8 + 2 + PB} slashing damage."] }],
};

const SCALE = { proficiencyBonus: 3, attackBonus: 7, hitPoints: 30, hitDice: "5d8" };

describe("a summoned creature's stat block", () => {
  it("adds the proficiency bonus to the armor class, saves, skills and passive Perception", () => {
    const lines = summonEntries(STEEL_DEFENDER_TCE, SCALE).filter(
      (entry) => typeof entry === "string",
    );
    expect(lines).toEqual(
      expect.arrayContaining([
        "{@b Hit Points} 30 (5d8)",
        "{@b Saving Throws} Dex +4, Con +5",
        "{@b Skills} Athletics +5, Perception +6",
        "{@b Senses} darkvision 60 ft., passive Perception 16",
      ]),
    );
    expect(summonEntries(BEAST_OF_THE_LAND_TCE, SCALE)).toContain(
      "{@b Armor Class} 16 (natural armor)",
    );
  });

  it("puts the summoner's attack bonus and proficiency bonus in its actions, keeping each die", () => {
    expect(JSON.stringify(summonEntries(STEEL_DEFENDER_TCE, SCALE))).toContain(
      "{@atk mw} {@hit 7} to hit. {@h}{@damage 1d8 + 3} force damage.",
    );
    expect(JSON.stringify(summonEntries(STEEL_DEFENDER_TCE, SCALE))).toContain(
      "Restores {@dice 2d8 + 3} hit points.",
    );
    expect(JSON.stringify(summonEntries(BEAST_OF_THE_LAND_TCE, SCALE))).toContain(
      "{@damage 1d8 + 5} slashing damage.",
    );
  });

  it("keeps upstream's words for the attack bonus where the summoner casts no spells, and shows hit points alone with no Hit Dice", () => {
    const entries = summonEntries(STEEL_DEFENDER_TCE, {
      proficiencyBonus: 2,
      attackBonus: null,
      hitPoints: 15,
    });
    expect(entries).toContain("{@b Hit Points} 15");
    expect(JSON.stringify(entries)).toContain("{@hitYourSpellAttack}");
  });

  it("raises a numbered armor class and one written as text by the summoner's bonus", () => {
    const raised = { ...SCALE, armorClassBonus: 2 };
    expect(summonEntries(STEEL_DEFENDER_TCE, raised)).toContain(
      "{@b Armor Class} 17 (natural armor)",
    );
    expect(summonEntries(BEAST_OF_THE_LAND_TCE, raised)).toContain(
      "{@b Armor Class} 18 (natural armor)",
    );
  });

  it("sums a negative number before the proficiency bonus, keeping a sign", () => {
    const block = { ...STEEL_DEFENDER_TCE, save: { dex: "-1 plus PB", con: "-4 plus PB" } };
    expect(summonEntries(block, SCALE)).toContain("{@b Saving Throws} Dex +2, Con -1");
  });
});
