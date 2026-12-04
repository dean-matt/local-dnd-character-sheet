import { describe, expect, it } from "vitest";
import {
  averageHitPoints,
  type HitDie,
  type HitPointLevel,
  hitDiceRecovered,
  hitDieHealing,
  hitPointSource,
  maxHitPoints,
} from "./index.ts";

const levels = (die: HitDie, count: number): HitPointLevel[] =>
  Array.from({ length: count }, () => ({ die }));

describe("averageHitPoints", () => {
  it.each([
    [6, 4],
    [8, 5],
    [10, 6],
    [12, 7],
  ] as const)("a d%i gives the class table's %i", (die, expected) => {
    expect(averageHitPoints(die)).toBe(expected);
  });
});

describe("maxHitPoints", () => {
  it("gives level 1 the highest face of the die", () => {
    expect(maxHitPoints(levels(10, 1), 0).total).toBe(10);
  });

  it("gives levels after the first the average", () => {
    expect(maxHitPoints(levels(10, 3), 0).total).toBe(10 + 6 + 6);
  });

  it("takes a roll over the average, except at level 1", () => {
    const rolled: HitPointLevel[] = [
      { die: 10, rolled: 2 },
      { die: 10, rolled: 9 },
    ];
    expect(maxHitPoints(rolled, 0).total).toBe(10 + 9);
  });

  it("adds the constitution modifier once per level", () => {
    expect(maxHitPoints(levels(8, 4), 2).total).toBe(8 + 5 + 5 + 5 + 4 * 2);
  });

  it("moves every level's contribution when the constitution modifier changes", () => {
    const eight = levels(8, 5);
    expect(maxHitPoints(eight, 3).total - maxHitPoints(eight, 2).total).toBe(5);
    expect(maxHitPoints(eight, 1).total - maxHitPoints(eight, 0).total).toBe(5);
  });

  it("sums a multiclass list in the order the levels were taken", () => {
    const fighterThenWizard: HitPointLevel[] = [{ die: 10 }, { die: 10 }, { die: 6 }];
    const wizardThenFighter: HitPointLevel[] = [{ die: 6 }, { die: 6 }, { die: 10 }];
    expect(maxHitPoints(fighterThenWizard, 1).total).toBe(10 + 6 + 4 + 3);
    expect(maxHitPoints(wizardThenFighter, 1).total).toBe(6 + 4 + 6 + 3);
  });

  it("names the one-hit-point floor where it applies", () => {
    expect(maxHitPoints([{ die: 6 }, { die: 6 }], -5).terms[1]?.label).toBe(
      "Level 2: d6 average 4 -5 Con (min 1)",
    );
  });

  it("labels one term per level and sums them to the total", () => {
    const result = maxHitPoints([{ die: 8 }, { die: 8 }, { die: 8, rolled: 7 }], 2);
    expect(result.terms).toEqual([
      { label: "Level 1: d8 highest 8 +2 Con", value: 10 },
      { label: "Level 2: d8 average 5 +2 Con", value: 7 },
      { label: "Level 3: d8 rolled 7 +2 Con", value: 9 },
    ]);
    expect(result.total).toBe(26);
  });

  it("floors a level at 1 hit point however punishing the modifier", () => {
    expect(maxHitPoints(levels(6, 3), -5).total).toBe(1 + 1 + 1);
  });

  it("rejects a level list with no levels", () => {
    expect(() => maxHitPoints([], 0)).toThrow(RangeError);
  });

  it.each([4, 20, 0])("rejects a d%i, which no class has", (die) => {
    expect(() => maxHitPoints([{ die: die as HitDie }], 0)).toThrow(RangeError);
  });

  it("counts a gain a d8 cannot roll as given, still at least 1 a level", () => {
    const result = maxHitPoints([{ die: 8 }, { die: 8, rolled: 15 }, { die: 8, rolled: -3 }], 0);
    expect(result.total).toBe(8 + 15 + 1);
    expect(result.terms.map((term) => term.label)).toEqual([
      "Level 1: d8 highest 8 +0 Con",
      "Level 2: d8 typed 15 +0 Con",
      "Level 3: d8 typed -3 +0 Con (min 1)",
    ]);
  });

  it("rejects a fractional gain", () => {
    expect(() => maxHitPoints([{ die: 8 }, { die: 8, rolled: 1.5 }], 0)).toThrow(RangeError);
  });

  it("rejects a corrupt gain on the first level, which otherwise discards it", () => {
    expect(() => maxHitPoints([{ die: 8, rolled: 1.5 }], 0)).toThrow(RangeError);
  });
});

describe("hitPointSource", () => {
  it("names the first level highest, an unset gain average, and a gain past the die typed", () => {
    expect(hitPointSource({ die: 8, rolled: 3 }, true)).toBe("highest");
    expect(hitPointSource({ die: 8 }, false)).toBe("average");
    expect(hitPointSource({ die: 8, rolled: 8 }, false)).toBe("rolled");
    expect(hitPointSource({ die: 8, rolled: 9 }, false)).toBe("typed");
    expect(hitPointSource({ die: 8, rolled: 0 }, false)).toBe("typed");
  });

  it("names a typed gain within the die typed, not rolled", () => {
    expect(hitPointSource({ die: 8, rolled: 6, typed: true }, false)).toBe("typed");
    expect(maxHitPoints([{ die: 8 }, { die: 8, rolled: 6, typed: true }], 0).terms[1]?.label).toBe(
      "Level 2: d8 typed 6 +0 Con",
    );
  });
});

describe("hitDiceRecovered", () => {
  it.each([
    [1, 1],
    [2, 1],
    [3, 1],
    [8, 4],
    [9, 4],
    [20, 10],
  ])("a classic long rest returns %i of %i dice", (total, expected) => {
    expect(hitDiceRecovered([total], "classic")).toBe(expected);
  });

  it.each([1, 8, 20])("a 2024 long rest returns all %i dice", (total) => {
    expect(hitDiceRecovered([total], "one")).toBe(total);
  });

  it("halves the pools together, not one by one", () => {
    expect(hitDiceRecovered([1, 1], "classic")).toBe(1);
    expect(hitDiceRecovered([2, 2], "classic")).toBe(2);
    expect(hitDiceRecovered([5, 5], "classic")).toBe(5);
  });

  it.each(["classic", "one"] as const)("returns nothing from an empty pool under %s", (edition) => {
    expect(hitDiceRecovered([], edition)).toBe(0);
    expect(hitDiceRecovered([0, 0], edition)).toBe(0);
  });

  it.each([-1, 1.5])("rejects a pool of %s", (total) => {
    expect(() => hitDiceRecovered([1, total], "classic")).toThrow(RangeError);
  });
});

describe("hitDieHealing", () => {
  it.each([
    [5, 2, "classic", 7],
    [1, -3, "classic", 0],
    [1, -3, "one", 1],
    [4, -1, "one", 3],
  ] as const)(
    "a roll of %i with a modifier of %i under %s regains %i",
    (roll, modifier, edition, expected) => {
      expect(hitDieHealing(roll, modifier, edition)).toBe(expected);
    },
  );

  it("raises the healing to a feature's floor, and leaves a higher roll as it is", () => {
    expect(hitDieHealing(1, 1, "classic", 6)).toBe(6);
    expect(hitDieHealing(7, 1, "classic", 6)).toBe(8);
  });

  it("refuses a fractional roll", () => {
    expect(() => hitDieHealing(1.5, 0, "classic")).toThrow(RangeError);
  });
});
