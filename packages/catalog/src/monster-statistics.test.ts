import { describe, expect, it } from "vitest";
import { monsterStatistics } from "./index.ts";

const SCORES = { str: 23, dex: 14, con: 18, int: 7, wis: 12, cha: 7 };
// Giant Ape's, as the 2014 bestiary prints them.
const COMBAT = { ac: [12], cr: "7", speed: { walk: 40, climb: 40 } };
const READ = {
  armorClass: 12,
  proficiencyBonus: 3,
  initiative: { bonus: 2 },
  speed: { walk: 40, climb: 40 },
  attacks: [],
};

describe("monsterStatistics", () => {
  it("reads the six scores and the saves and skills the stat block lists", () => {
    expect(
      monsterStatistics({
        ...SCORES,
        ...COMBAT,
        save: { con: "+7", wis: "+4" },
        skill: { athletics: "+9", "Sleight of Hand": "-1", stealth: "+4 (+6 while in snake form)" },
      }),
    ).toEqual({
      scores: SCORES,
      saves: { con: 7, wis: 4 },
      skills: { athletics: 9, "sleight of hand": -1, stealth: 4 },
      ...READ,
    });
  });

  it("lists nothing it cannot read as a plain bonus", () => {
    expect(
      monsterStatistics({
        ...SCORES,
        ...COMBAT,
        save: { dex: "+2 plus PB", luck: "+1" },
        skill: { perception: "+0 plus PB × 2", other: [{ oneOf: { arcana: "+7" } }] },
      }),
    ).toEqual({ scores: SCORES, saves: {}, skills: {}, ...READ });
  });

  it.each([
    [
      {
        ac: [
          { ac: 15, from: ["natural armor"] },
          { ac: 18, braces: true },
        ],
      },
      { armorClass: 15 },
    ],
    [{ cr: { cr: "1/2", lair: "1" } }, { proficiencyBonus: 2 }],
    [{ cr: "17" }, { proficiencyBonus: 6 }],
    [{ initiative: { proficiency: 1 } }, { initiative: { bonus: 5 } }],
    [{ initiative: { advantageMode: "adv" } }, { initiative: { bonus: 2, mode: "advantage" } }],
    [{ initiative: 4 }, { initiative: { bonus: 4 } }],
    [
      { speed: { swim: { number: 30, condition: "(in water)" }, canHover: true } },
      { speed: { walk: 0, swim: 30 } },
    ],
  ])("reads %j", (field, read) => {
    expect(monsterStatistics({ ...SCORES, ...COMBAT, ...field })).toMatchObject(read);
  });

  it("reads each attack's bonus and the damage a hit deals, in both editions' wording", () => {
    // Giant Ape's and Giant Spider's, from the 2014 and the 2024 bestiary.
    const action = [
      { name: "Multiattack", entries: ["The ape makes two fist attacks."] },
      {
        name: "Fist",
        entries: ["{@atk mw} {@hit 9} to hit. {@h}22 ({@damage 3d10 + 6}) bludgeoning damage."],
      },
      {
        name: "Bite",
        entries: [
          "{@atkr m} {@hit 5}, reach 5 ft. {@h}7 ({@damage 1d8 + 3}) Piercing damage plus 7 ({@damage 2d6}) Poison damage.",
        ],
      },
      {
        name: "Web {@recharge 5}",
        entries: ["{@atk rw} {@hit 5} to hit. {@h}The target is {@condition restrained}."],
      },
    ];
    expect(monsterStatistics({ ...SCORES, ...COMBAT, action })?.attacks).toEqual([
      { name: "Fist", bonus: 9, damage: [{ dice: "3d10", bonus: 6, type: "bludgeoning" }] },
      {
        name: "Bite",
        bonus: 5,
        damage: [
          { dice: "1d8", bonus: 3, type: "piercing" },
          { dice: "2d6", bonus: 0, type: "poison" },
        ],
      },
      { name: "Web {@recharge 5}", bonus: 5, damage: [] },
    ]);
  });

  it.each([
    [
      "a versatile alternative",
      "{@h}4 ({@damage 1d6 + 1}) slashing damage, or 5 ({@damage 1d8 + 1}) slashing damage if used with two hands.",
    ],
    [
      "a save's damage",
      "{@h}7 ({@damage 1d8 + 3}) piercing damage, and the target takes 9 ({@damage 2d8}) poison damage on a failed save.",
    ],
  ])("leaves out %s", (_, hit) => {
    const action = [{ name: "Strike", entries: [`{@atk mw} {@hit 3} to hit. ${hit}`] }];
    expect(monsterStatistics({ ...SCORES, ...COMBAT, action })?.attacks[0]?.damage).toHaveLength(1);
  });

  it.each([
    ["a flat number", "{@h}1 piercing damage.", { dice: "", bonus: 1, type: "piercing" }],
    [
      "dice with no average",
      "{@h}{@damage 2d6} Force damage.",
      { dice: "2d6", bonus: 0, type: "force" },
    ],
    [
      "a choice of two types",
      "{@h}10 ({@damage 3d6}) Necrotic or Radiant damage.",
      { dice: "3d6", bonus: 0, type: "necrotic or radiant" },
    ],
  ])("reads a hit that deals %s", (_, hit, damage) => {
    const action = [{ name: "Strike", entries: [`{@atk mw} {@hit 3} to hit. ${hit}`] }];
    expect(monsterStatistics({ ...SCORES, ...COMBAT, action })?.attacks[0]?.damage).toEqual([
      damage,
    ]);
  });

  it("skips an attack whose bonus scales with a summoner's", () => {
    const action = [{ name: "Bite", entries: ["{@atk mw} PB + {@hit 3} to hit."] }];
    expect(monsterStatistics({ ...SCORES, ...COMBAT, action })?.attacks).toEqual([]);
  });

  it("is null where a score, armor class, rating or speed is no plain number", () => {
    expect(monsterStatistics({ ...SCORES, ...COMBAT, int: null })).toBeNull();
    expect(monsterStatistics({ str: 10, ...COMBAT })).toBeNull();
    expect(monsterStatistics({ ...SCORES, ...COMBAT, ac: [{ special: "varies" }] })).toBeNull();
    expect(monsterStatistics({ ...SCORES, ...COMBAT, cr: undefined })).toBeNull();
    expect(monsterStatistics({ ...SCORES, ...COMBAT, speed: undefined })).toBeNull();
    expect(monsterStatistics("Giant Ape")).toBeNull();
  });
});
