import { describe, expect, it } from "vitest";
import { beastCompanionEntries, beastCompanionHitPoints, summonEntries } from "./index.ts";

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

// Every field but the prose is upstream's own, at the pinned tag.
const WOLF_MM = {
  name: "Wolf",
  source: "MM",
  size: ["M"],
  type: "beast",
  ac: [{ ac: 13, from: ["natural armor"] }],
  hp: { average: 11, formula: "2d8 + 2" },
  speed: { walk: 40 },
  str: 12,
  dex: 15,
  con: 12,
  int: 3,
  wis: 12,
  cha: 6,
  skill: { perception: "+3", stealth: "+4" },
  passive: 13,
  cr: "1/4",
  action: [
    {
      name: "Bite",
      entries: [
        "{@atk mw} {@hit 4} to hit. {@h}7 ({@damage 2d4 + 2}) piercing damage. A {@dc 11} Strength saving throw.",
      ],
    },
  ],
};

const CAT_MM = {
  name: "Cat",
  source: "MM",
  size: ["T"],
  type: "beast",
  ac: [12],
  hp: { average: 2, formula: "1d4" },
  save: { dex: "+4" },
  action: [{ name: "Claws", entries: ["{@atk mw} {@hit 0} to hit. {@h}1 slashing damage."] }],
};

describe("a beast companion's stat block", () => {
  const COMPANION = { proficiencyBonus: 3, minimumHitPoints: 12 };

  it("adds the proficiency bonus to the armor class, skills and passive Perception", () => {
    expect(beastCompanionEntries(WOLF_MM, COMPANION)).toEqual(
      expect.arrayContaining([
        "{@b Armor Class} 16 (natural armor)",
        "{@b Skills} Perception +6, Stealth +7",
        "{@b Senses} passive Perception 16",
      ]),
    );
    expect(beastCompanionEntries(CAT_MM, COMPANION)).toEqual(
      expect.arrayContaining(["{@b Armor Class} 15", "{@b Saving Throws} Dex +7"]),
    );
  });

  it("adds it to attack and damage rolls, and to no save DC", () => {
    expect(JSON.stringify(beastCompanionEntries(WOLF_MM, COMPANION))).toContain(
      "{@atk mw} {@hit 7} to hit. {@h}10 ({@damage 2d4 + 5}) piercing damage. A {@dc 11} Strength",
    );
    expect(JSON.stringify(beastCompanionEntries(CAT_MM, COMPANION))).toContain(
      "{@hit 3} to hit. {@h}4 slashing damage.",
    );
  });

  it("sums the bonus into a negative modifier, and adds one to a die with none", () => {
    const bite = (dice: string) => ({
      ...WOLF_MM,
      action: [{ name: "Bite", entries: [`{@h}1 ({@damage ${dice}}) piercing damage.`] }],
    });
    expect(JSON.stringify(beastCompanionEntries(bite("1d4 - 1"), COMPANION))).toContain(
      "{@h}4 ({@damage 1d4 + 2}) piercing damage.",
    );
    expect(JSON.stringify(beastCompanionEntries(bite("1d4"), COMPANION))).toContain(
      "{@h}4 ({@damage 1d4 + 3}) piercing damage.",
    );
    expect(
      JSON.stringify(beastCompanionEntries(bite("1d4 - 2"), { ...COMPANION, proficiencyBonus: 2 })),
    ).toContain("{@h}3 ({@damage 1d4}) piercing damage.");
  });

  it("takes the higher of its own hit points and the minimum", () => {
    expect(beastCompanionEntries(WOLF_MM, { ...COMPANION, minimumHitPoints: 8 })).toContain(
      "{@b Hit Points} 11 (2d8 + 2)",
    );
    expect(beastCompanionEntries(WOLF_MM, { ...COMPANION, minimumHitPoints: 20 })).toContain(
      "{@b Hit Points} 20",
    );
    expect(beastCompanionHitPoints(WOLF_MM, 8)).toBe(11);
    expect(beastCompanionHitPoints(WOLF_MM, 20)).toBe(20);
  });
});
