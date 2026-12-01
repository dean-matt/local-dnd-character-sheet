import { describe, expect, it } from "vitest";
import { summonHitPoints } from "./index.ts";

describe("summonHitPoints", () => {
  it("adds the base, the ability modifier and the amount per class level", () => {
    expect(summonHitPoints(2, 5, 3, { ability: "int", modifier: 3 })).toEqual({
      total: 20,
      terms: [
        { label: "Base", value: 2 },
        { label: "Intelligence", value: 3 },
        { label: "5 per class level", value: 15 },
      ],
    });
  });

  it("leaves the modifier out where the block adds none", () => {
    expect(summonHitPoints(4, 4, 7).total).toBe(32);
  });

  it("leaves out a base of 0", () => {
    expect(summonHitPoints(0, 4, 3).terms).toEqual([{ label: "4 per class level", value: 12 }]);
  });

  it("rejects a class level below 1", () => {
    expect(() => summonHitPoints(5, 5, 0)).toThrow(RangeError);
  });
});
