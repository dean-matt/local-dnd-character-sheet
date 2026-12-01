import { describe, expect, it } from "vitest";
import { monsterStatistics } from "./index.ts";

const SCORES = { str: 23, dex: 14, con: 18, int: 7, wis: 12, cha: 7 };

describe("monsterStatistics", () => {
  it("reads the six scores and the saves and skills the stat block lists", () => {
    expect(
      monsterStatistics({
        ...SCORES,
        save: { con: "+7", wis: "+4" },
        skill: { athletics: "+9", "Sleight of Hand": "-1", stealth: "+4 (+6 while in snake form)" },
      }),
    ).toEqual({
      scores: SCORES,
      saves: { con: 7, wis: 4 },
      skills: { athletics: 9, "sleight of hand": -1, stealth: 4 },
    });
  });

  it("lists nothing it cannot read as a plain bonus", () => {
    expect(
      monsterStatistics({
        ...SCORES,
        save: { dex: "+2 plus PB", luck: "+1" },
        skill: { perception: "+0 plus PB × 2", other: [{ oneOf: { arcana: "+7" } }] },
      }),
    ).toEqual({ scores: SCORES, saves: {}, skills: {} });
  });

  it("is null where a score is no plain number", () => {
    expect(monsterStatistics({ ...SCORES, int: null })).toBeNull();
    expect(monsterStatistics({ str: 10 })).toBeNull();
    expect(monsterStatistics("Giant Ape")).toBeNull();
  });
});
