import { describe, expect, it } from "vitest";
import { diceRange, tryDiceRange, typedResult, typedRoll } from "./typedRoll.ts";

describe("diceRange", () => {
  it("spans the dice and leaves the modifier out", () => {
    expect(diceRange("2d6+3")).toEqual({ min: 2, max: 12, modifier: 3 });
    expect(diceRange("1d20-1")).toEqual({ min: 1, max: 20, modifier: -1 });
  });
});

describe("tryDiceRange", () => {
  it("is diceRange where the notation parses and undefined where it does not", () => {
    expect(tryDiceRange("2d6+3")).toEqual(diceRange("2d6+3"));
    expect(tryDiceRange("not dice")).toBeUndefined();
  });
});

describe("typedResult", () => {
  it("takes a whole number inside the range", () => {
    expect(typedResult("7", 1, 8)).toBe(7);
  });

  it("refuses blank, fractional and out-of-range text", () => {
    expect(typedResult("", 1, 8)).toBeUndefined();
    expect(typedResult("2.5", 1, 8)).toBeUndefined();
    expect(typedResult("9", 1, 8)).toBeUndefined();
    expect(typedResult("0", 1, 8)).toBeUndefined();
  });
});

describe("typedRoll", () => {
  it("adds the modifier to the dice typed", () => {
    expect(typedRoll("2d4+2", 5)).toMatchObject({ total: 7, modifier: 2, dice: [] });
  });
});
