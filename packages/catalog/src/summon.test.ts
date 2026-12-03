import { describe, expect, it } from "vitest";
import {
  beastCompanionEntries,
  beastCompanionHitPoints,
  spellSummonEntries,
  spellSummonHitPoints,
  summonEntries,
} from "./index.ts";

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
const BEAST_OF_THE_LAND_XPHB = {
  name: "Beast of the Land",
  source: "XPHB",
  size: ["M"],
  type: "beast",
  ac: [{ special: "13 plus your Wisdom modifier" }],
  hp: { special: "5 plus five times your Ranger level" },
  speed: { walk: 40, climb: 40 },
  str: 14,
  dex: 14,
  con: 15,
  int: 8,
  wis: 14,
  cha: 11,
  senses: ["Darkvision 60 ft."],
  passive: 12,
  trait: [
    {
      name: "Primal Bond",
      entries: ["Add your Proficiency Bonus to any ability check or saving throw the beast makes."],
    },
  ],
  action: [
    {
      name: "Beast's Strike",
      entries: [
        "{@atkr m} {@hitYourSpellAttack Bonus equals your spell attack modifier}, reach 5 ft. {@h}{@damage 1d8 + 2} plus your Wisdom modifier Slashing damage.",
      ],
    },
  ],
};

const STEEL_DEFENDER_EFA = {
  name: "Steel Defender",
  source: "EFA",
  ac: [{ special: "12 + your Intelligence modifier" }],
  hp: { special: "5 + five times your Artificer level" },
  str: 14,
  dex: 12,
  con: 14,
  int: 4,
  wis: 10,
  cha: 6,
  passive: 10,
  trait: [
    {
      name: "Steel Bond",
      entries: [
        "Add your {@variantrule Proficiency|XPHB|Proficiency Bonus} to any ability check or saving throw the defender makes.",
      ],
    },
  ],
  action: [
    { name: "Repair (3/Day)", entries: ["Regains {@dice 2d8} plus your Intelligence modifier."] },
  ],
};

const MODIFIERS = { str: 0, dex: 2, con: 1, int: 4, wis: 3, cha: -1 } as const;

describe("a 2024 companion's stat block", () => {
  const scale = {
    ...SCALE,
    abilityModifier: (ability: keyof typeof MODIFIERS) => MODIFIERS[ability],
  };

  it("sums the summoner's ability modifier into its armor class and rolls", () => {
    const beast = summonEntries(BEAST_OF_THE_LAND_XPHB, scale);
    expect(beast).toContain("{@b Armor Class} 16");
    expect(JSON.stringify(beast)).toContain("{@hit 7}, reach 5 ft. {@h}{@damage 1d8 + 5} Slashing");
    const defender = summonEntries(STEEL_DEFENDER_EFA, scale);
    expect(defender).toContain("{@b Armor Class} 16");
    expect(JSON.stringify(defender)).toContain("Regains {@dice 2d8 + 4}.");
  });

  it("subtracts a negative modifier from a roll", () => {
    const block = {
      ...STEEL_DEFENDER_EFA,
      action: [{ name: "Rend", entries: ["{@dice 1d4} plus your Charisma modifier"] }],
    };
    expect(JSON.stringify(summonEntries(block, scale))).toContain("{@dice 1d4 - 1}");
  });

  it("adds the proficiency bonus to every save and to passive Perception where a trait says so", () => {
    const lines = summonEntries(BEAST_OF_THE_LAND_XPHB, scale);
    expect(lines).toContain("{@b Saving Throws} Str +5, Dex +5, Con +5, Int +2, Wis +5, Cha +3");
    expect(lines).toContain("{@b Senses} Darkvision 60 ft., passive Perception 15");
    expect(summonEntries(STEEL_DEFENDER_EFA, scale)).toContain(
      "{@b Saving Throws} Str +5, Dex +4, Con +5, Int +0, Wis +3, Cha +1",
    );
  });

  it("leaves the ability's words where no modifiers are given", () => {
    expect(summonEntries(BEAST_OF_THE_LAND_XPHB, SCALE)).toContain(
      "{@b Armor Class} 13 plus your Wisdom modifier",
    );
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

// Every field but the prose is upstream's own, at the pinned tag.
const BESTIAL_SPIRIT_LAND_TCE = {
  name: "Bestial Spirit (Land)",
  source: "TCE",
  summonedBySpell: "Summon Beast|TCE",
  summonedBySpellLevel: 2,
  ac: [{ special: "11 + the level of the spell (natural armor)" }],
  hp: { special: "30 + 5 for each spell level above 2nd" },
  action: [
    {
      name: "Maul",
      entries: [
        "{@atk mw} {@hitYourSpellAttack} to hit. {@h}{@damage 1d8 + 4 + summonSpellLevel} piercing damage.",
      ],
    },
  ],
};

const OTHERWORLDLY_STEED_XPHB = {
  name: "Otherworldly Steed",
  source: "XPHB",
  ac: [{ special: "10 + 1 per spell level" }],
  hp: {
    special:
      "5 + 10 per spell level (the steed has a number of Hit Dice [d10s] equal to the spell's level)",
  },
  bonus: [{ name: "Healing Touch", entries: ["{@dice 2d8 + summonSpellLevel}."] }],
};

const ANIMATED_OBJECT_XPHB = {
  name: "Animated Object",
  source: "XPHB",
  action: [{ name: "Slam", entries: ["{@damage (summonSpellLevel - 3)d6 + 3|2d6 + 3}."] }],
};

describe("a spell's summon at the level cast", () => {
  it("reads hit points for each level above the spell's, or per level, or as printed", () => {
    expect(spellSummonHitPoints(BESTIAL_SPIRIT_LAND_TCE, 2)).toBe(30);
    expect(spellSummonHitPoints(BESTIAL_SPIRIT_LAND_TCE, 4)).toBe(40);
    expect(spellSummonHitPoints(OTHERWORLDLY_STEED_XPHB, 3)).toBe(35);
    expect(spellSummonHitPoints({ hp: { average: 11, formula: "2d8 + 2" } }, 1)).toBe(11);
  });

  it("reads no hit points where the stat block prints one figure per version", () => {
    const base = {
      hp: {
        special: "20 (Air only) or 30 (Land and Water only) + 5 for each spell level above 2nd",
      },
    };
    expect(spellSummonHitPoints(base, 3)).toBeNull();
  });

  it("sums the spell's level into its armor class and rolls, and puts the caster's attack bonus on its attacks", () => {
    const entries = spellSummonEntries(BESTIAL_SPIRIT_LAND_TCE, {
      level: 4,
      attackBonus: 7,
      hitPoints: 40,
    });
    expect(entries).toContain("{@b Armor Class} 15 (natural armor)");
    expect(entries).toContain("{@b Hit Points} 40");
    expect(JSON.stringify(entries)).toContain(
      "{@atk mw} {@hit 7} to hit. {@h}{@damage 1d8 + 8} piercing damage.",
    );
  });

  it("reads armor class per spell level and Hit Dice from the die the hit points name", () => {
    const entries = spellSummonEntries(OTHERWORLDLY_STEED_XPHB, {
      level: 3,
      attackBonus: null,
      hitPoints: 35,
    });
    expect(entries).toContain("{@b Armor Class} 13");
    expect(entries).toContain("{@b Hit Points} 35 (3d10)");
    expect(JSON.stringify(entries)).toContain("{@dice 2d8 + 3}.");
  });

  it("keeps a printed Hit Dice formula only while the hit points are the printed ones", () => {
    const wolf = { hp: { average: 11, formula: "2d8 + 2" } };
    const at = (hitPoints: number) =>
      spellSummonEntries(wolf, { level: 1, attackBonus: null, hitPoints });
    expect(at(11)).toContain("{@b Hit Points} 11 (2d8 + 2)");
    expect(at(14)).toContain("{@b Hit Points} 14");
  });

  it("reads as printed with no spell level, but for the hit points given", () => {
    const entries = spellSummonEntries(BESTIAL_SPIRIT_LAND_TCE, {
      level: null,
      attackBonus: null,
      hitPoints: 35,
    });
    expect(entries).toContain("{@b Armor Class} 11 + the level of the spell (natural armor)");
    expect(entries).toContain("{@b Hit Points} 35");
    expect(JSON.stringify(entries)).toContain("summonSpellLevel");
  });

  it("counts dice from the spell's level and drops the display text the lowest level prints", () => {
    expect(
      JSON.stringify(
        spellSummonEntries(ANIMATED_OBJECT_XPHB, { level: 6, attackBonus: 5, hitPoints: 60 }),
      ),
    ).toContain("{@damage 3d6 + 3}.");
  });
});
