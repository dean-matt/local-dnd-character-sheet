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

  it("is null where a score, armor class, rating or speed is no plain number", () => {
    expect(monsterStatistics({ ...SCORES, ...COMBAT, int: null })).toBeNull();
    expect(monsterStatistics({ str: 10, ...COMBAT })).toBeNull();
    expect(monsterStatistics({ ...SCORES, ...COMBAT, ac: [{ special: "varies" }] })).toBeNull();
    expect(monsterStatistics({ ...SCORES, ...COMBAT, cr: undefined })).toBeNull();
    expect(monsterStatistics({ ...SCORES, ...COMBAT, speed: undefined })).toBeNull();
    expect(monsterStatistics("Giant Ape")).toBeNull();
  });
});
