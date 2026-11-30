import { describe, expect, it } from "vitest";
import { rollDice } from "./index.ts";

/** A random source that yields exactly the given die values, for a die of `faces` sides. */
function loaded(faces: number, ...values: number[]): () => number {
  const queue = [...values];
  return () => {
    const value = queue.shift();
    if (value === undefined) throw new Error("loaded die ran out of values");
    return (value - 1) / faces;
  };
}

/** A random source that yields the given `[faces, value]` pairs, for mixed dice. */
function loadedMixed(...rolls: [number, number][]): () => number {
  const queue = [...rolls];
  return () => {
    const roll = queue.shift();
    if (roll === undefined) throw new Error("loaded die ran out of values");
    const [faces, value] = roll;
    return (value - 1) / faces;
  };
}

const values = (roll: { dice: { value: number }[] }) => roll.dice.map((die) => die.value);
const kept = (roll: { dice: { value: number; kept: boolean }[] }) =>
  roll.dice.filter((die) => die.kept).map((die) => die.value);

describe("rollDice", () => {
  it("rolls a single die with no modifier", () => {
    const roll = rollDice("1d20", { random: loaded(20, 14) });
    expect(roll).toEqual({
      total: 14,
      modifier: 0,
      notation: "1d20",
      dice: [{ faces: 20, value: 14, kept: true, sign: 1 }],
      critical: false,
      mode: "normal",
    });
  });

  it("defaults an omitted count to one", () => {
    const roll = rollDice("d6", { random: loaded(6, 4) });
    expect(roll.total).toBe(4);
    expect(roll.notation).toBe("1d6");
  });

  it("adds a positive modifier", () => {
    const roll = rollDice("2d6+3", { random: loaded(6, 2, 5) });
    expect(roll.total).toBe(10);
    expect(roll.modifier).toBe(3);
  });

  it("subtracts a negative modifier", () => {
    const roll = rollDice("1d8-1", { random: loaded(8, 8) });
    expect(roll.total).toBe(7);
    expect(roll.modifier).toBe(-1);
  });

  it("keeps the highest dice and reports the discarded ones", () => {
    const roll = rollDice("4d6kh3", { random: loaded(6, 1, 5, 3, 6) });
    expect(values(roll)).toEqual([1, 5, 3, 6]);
    expect(kept(roll)).toEqual([5, 3, 6]);
    expect(roll.total).toBe(14);
  });

  it("keeps the lowest die", () => {
    const roll = rollDice("2d20kl1", { random: loaded(20, 17, 4) });
    expect(kept(roll)).toEqual([4]);
    expect(roll.total).toBe(4);
  });

  it("tolerates whitespace around operators and reports canonical notation", () => {
    const roll = rollDice(" 2d6 + 3 ", { random: loaded(6, 1, 1) });
    expect(roll.total).toBe(5);
    expect(roll.notation).toBe("2d6+3");
  });

  it("reads a run of spaces as one", () => {
    const roll = rollDice("2d6   +   3", { random: loaded(6, 1, 1) });
    expect(roll.total).toBe(5);
    expect(roll.notation).toBe("2d6+3");
  });

  it.each(["1d6    4", "1d6 4", "1d2 0", "1 2d6"])(
    "rejects %o rather than reading it as a bigger die",
    (n) => {
      expect(() => rollDice(n)).toThrow(SyntaxError);
    },
  );

  it("takes advantage on a clause that keeps the only die", () => {
    const roll = rollDice("1d20kh1", { mode: "advantage", random: loaded(20, 8, 19) });
    expect(kept(roll)).toEqual([19]);
  });

  it.each(["1d", "3d", "20d"])("reports %o as malformed, not as a leading constant", (n) => {
    expect(() => rollDice(n)).toThrow(/Invalid dice notation/);
  });

  it("rolls twice and keeps the higher on advantage", () => {
    const roll = rollDice("1d20+5", { mode: "advantage", random: loaded(20, 8, 19) });
    expect(values(roll)).toEqual([8, 19]);
    expect(kept(roll)).toEqual([19]);
    expect(roll.total).toBe(24);
  });

  it("rolls twice and keeps the lower on disadvantage", () => {
    const roll = rollDice("1d20", { mode: "disadvantage", random: loaded(20, 8, 19) });
    expect(kept(roll)).toEqual([8]);
    expect(roll.total).toBe(8);
  });

  it.each(["4d6kh3", "2d6", "2d20kh1", "2d6+1d20"])("rejects advantage on %s", (notation) => {
    expect(() => rollDice(notation, { mode: "advantage" })).toThrow(TypeError);
    expect(() => rollDice(notation, { mode: "advantage" })).toThrow(`"${notation}"`);
  });

  it("rolls the pools after a moded die once, signed", () => {
    const roll = rollDice("1d20+5-1d4", {
      mode: "advantage",
      random: loadedMixed([20, 8], [20, 19], [4, 4]),
    });
    expect(values(roll)).toEqual([8, 19, 4]);
    expect(roll.dice.map((die) => die.kept)).toEqual([false, true, true]);
    expect(roll.dice[2]?.sign).toBe(-1);
    expect(roll.total).toBe(19 + 5 - 4);
    expect(roll.notation).toBe("1d20-1d4+5");
  });

  it.each(["", "d", "20", "1d", "1d20kh", "1d20k2", "2d6+", "1d20 or bust", "-1d6", "3+1d6"])(
    "rejects %o with the input in the message",
    (notation) => {
      expect(() => rollDice(notation)).toThrow(`"${notation}"`);
    },
  );

  it.each([
    "0d6",
    "1001d6",
    "1d0",
    "1d1001",
    "2d6kh3",
    "1d6+1001",
    "1d6-1001",
    "4d6dl4",
    "4d6d4",
    "1d6+10000000000000000000-9999999999999999999",
    "1000d6+1d6",
    `1d6+${"9".repeat(400)}`,
    `1d6+${"9".repeat(400)}-${"9".repeat(400)}`,
  ])("rejects %s out of range", (notation) => {
    expect(() => rollDice(notation)).toThrow(RangeError);
  });

  it("sums several terms and reports every die in roll order", () => {
    const roll = rollDice("1d8+1d6+3", { random: loadedMixed([8, 5], [6, 2]) });
    expect(roll.dice).toEqual([
      { faces: 8, value: 5, kept: true, sign: 1 },
      { faces: 6, value: 2, kept: true, sign: 1 },
    ]);
    expect(roll.modifier).toBe(3);
    expect(roll.total).toBe(10);
  });

  it("subtracts a term's dice from the total and signs them", () => {
    const roll = rollDice("2d6-1d4", { random: loadedMixed([6, 4], [6, 3], [4, 2]) });
    expect(roll.dice.map((die) => die.sign)).toEqual([1, 1, -1]);
    expect(roll.modifier).toBe(0);
    expect(roll.total).toBe(5);
  });

  it("collects scattered constants into one modifier", () => {
    const roll = rollDice("1d2-2+2d3+5", { random: loadedMixed([2, 1], [3, 3], [3, 1]) });
    expect(roll.modifier).toBe(3);
    expect(roll.total).toBe(8);
    expect(roll.notation).toBe("1d2+2d3+3");
  });

  it("keeps a clause to its own term", () => {
    const roll = rollDice("4d6kh3+1d4", {
      random: loadedMixed([6, 1], [6, 5], [6, 3], [6, 6], [4, 2]),
    });
    expect(kept(roll)).toEqual([5, 3, 6, 2]);
    expect(roll.total).toBe(16);
  });

  it.each([
    ["4d6dl1", [5, 3, 6]],
    ["4d6d1", [5, 3, 6]],
    ["4d6dh1", [1, 5, 3]],
  ])("reads %s as the keep clause it inverts", (notation, expected) => {
    const roll = rollDice(notation, { random: loaded(6, 1, 5, 3, 6) });
    expect(values(roll)).toEqual([1, 5, 3, 6]);
    expect(kept(roll)).toEqual(expected);
  });

  it("rolls a drop clause and its keep spelling alike", () => {
    const drop = rollDice("4d6dl1", { random: loaded(6, 1, 5, 3, 6) });
    const keep = rollDice("4d6kh3", { random: loaded(6, 1, 5, 3, 6) });
    expect(drop).toEqual(keep);
  });

  it.each([
    ["1d8+1d6+3", "1d8+1d6+3"],
    ["2d6-1d4", "2d6-1d4"],
    ["2d8 + 1d6", "2d8+1d6"],
    ["1d2-2+2d3+5", "1d2+2d3+3"],
    ["4d6dl1", "4d6kh3"],
    ["4d6d1", "4d6kh3"],
    ["4D6DH1", "4d6kl3"],
    ["4d6d0", "4d6"],
    ["4d6kh4", "4d6"],
  ])("canonicalizes %s to %s and round-trips it", (notation, canonical) => {
    expect(rollDice(notation).notation).toBe(canonical);
    expect(rollDice(canonical).notation).toBe(canonical);
  });

  it("stays within the die's faces over many rolls", () => {
    const roll = rollDice("100d6");
    expect(roll.dice.every((die) => die.value >= 1 && die.value <= 6)).toBe(true);
  });

  it("rolls the dice twice and adds the modifier once on a critical", () => {
    const roll = rollDice("1d8+3", { critical: true, random: loaded(8, 5, 7) });
    expect(values(roll)).toEqual([5, 7]);
    expect(roll.modifier).toBe(3);
    expect(roll.total).toBe(15);
    expect(roll.notation).toBe("1d8+3");
  });

  it("counts the first set at its maximum and rolls the second on a maximum critical", () => {
    const roll = rollDice("2d8+3", {
      critical: true,
      maximumCritical: true,
      random: loaded(8, 1, 1, 5, 7),
    });
    expect(values(roll)).toEqual([8, 8, 5, 7]);
    expect(roll.total).toBe(31);
    expect(roll.critical).toBe(true);
  });

  it("maximizes the first copy of every pool on a maximum critical", () => {
    const roll = rollDice("1d8+1d6+3", {
      critical: true,
      maximumCritical: true,
      random: loadedMixed([8, 2], [8, 5], [6, 3], [6, 4]),
    });
    expect(values(roll)).toEqual([8, 5, 6, 4]);
    expect(roll.total).toBe(26);
  });

  it("maximizes only the kept dice of a keep clause and leaves a dropped one as rolled", () => {
    const roll = rollDice("4d6kh3", {
      critical: true,
      maximumCritical: true,
      random: loaded(6, 1, 2, 3, 4, 6, 6, 6, 1),
    });
    expect(roll.dice.slice(0, 4).filter((die) => die.kept)).toHaveLength(3);
    expect(roll.dice.slice(0, 4).filter((die) => die.kept && die.value === 6)).toHaveLength(3);
    expect(roll.dice.find((die) => !die.kept)?.value).toBe(1);
    expect(roll.total).toBe(18 + 18);
  });

  it("counts a subtracted pool at its maximum too, with its sign", () => {
    const roll = rollDice("2d6-1d4", {
      critical: true,
      maximumCritical: true,
      random: loadedMixed([6, 1], [6, 1], [6, 2], [6, 3], [4, 1], [4, 2]),
    });
    expect(roll.dice.map((die) => die.sign)).toEqual([1, 1, 1, 1, -1, -1]);
    expect(roll.total).toBe(12 + 5 - 4 - 2);
  });

  it("rolls normally when a maximum critical is asked for without a critical", () => {
    expect(values(rollDice("1d8", { maximumCritical: true, random: loaded(8, 3) }))).toEqual([3]);
  });

  it("doubles every pool of a critical and keeps each pool's dice together", () => {
    const roll = rollDice("1d8+1d6+3", {
      critical: true,
      random: loadedMixed([8, 5], [8, 7], [6, 2], [6, 4]),
    });
    expect(values(roll)).toEqual([5, 7, 2, 4]);
    expect(roll.total).toBe(21);
  });

  it("resolves a keep clause within each doubled pool, not across both", () => {
    const roll = rollDice("4d6kh3", { critical: true, random: loaded(6, 6, 6, 6, 6, 1, 1, 1, 1) });
    expect(kept(roll)).toEqual([6, 6, 6, 1, 1, 1]);
    expect(roll.total).toBe(21);
  });

  it.each(["advantage", "disadvantage"] as const)("rejects a critical with %s", (mode) => {
    expect(() => rollDice("1d20", { mode, critical: true })).toThrow(TypeError);
    expect(() => rollDice("1d20", { mode, critical: true })).toThrow('"1d20"');
  });

  it("doubles a subtracted pool on a critical and signs every die of it", () => {
    const roll = rollDice("2d6-1d4", {
      critical: true,
      random: loadedMixed([6, 4], [6, 3], [6, 5], [6, 1], [4, 2], [4, 3]),
    });
    expect(roll.dice.map((die) => die.sign)).toEqual([1, 1, 1, 1, -1, -1]);
    expect(roll.total).toBe(8);
  });

  it("records the critical on the roll it doubled and on no other", () => {
    expect(rollDice("1d8+3", { critical: true, random: loaded(8, 5, 7) }).critical).toBe(true);
    expect(rollDice("1d8+3", { random: loaded(8, 5) }).critical).toBe(false);
    expect(rollDice("1d20", { mode: "advantage", random: loaded(20, 9, 17) }).critical).toBe(false);
  });

  it("records the critical on a pooled notation with a keep clause", () => {
    const random = loaded(6, 6, 5, 4, 1, 6, 5, 4, 1);
    const doubled = rollDice("4d6kh3", { critical: true, random });
    expect(doubled.critical).toBe(true);
    expect(kept(doubled)).toEqual([6, 5, 4, 6, 5, 4]);

    const plain = rollDice("4d6kh3", { random: loaded(6, 6, 5, 4, 1) });
    expect(plain.critical).toBe(false);
    expect(kept(plain)).toEqual([6, 5, 4]);
  });

  it("counts a critical's extra dice against the bound on one roll", () => {
    expect(rollDice("500d6", { critical: true }).dice).toHaveLength(1000);
    expect(() => rollDice("501d6", { critical: true })).toThrow(RangeError);
    expect(() => rollDice("501d6", { critical: true })).toThrow("asks for 1002");
  });
});

describe("rollDice lowDice", () => {
  it("rerolls each die showing the threshold or less once, keeping the new die even when it is low", () => {
    const roll = rollDice("2d6+3", { lowDice: { atMost: 2 }, random: loaded(6, 1, 5, 2) });
    expect(values(roll)).toEqual([1, 2, 5]);
    expect(roll.dice.map((die) => die.kept)).toEqual([false, true, true]);
    expect(roll.total).toBe(2 + 5 + 3);
  });

  it("rerolls the dice of a critical's second copy too, and a high die not at all", () => {
    const roll = rollDice("1d8", {
      critical: true,
      lowDice: { atMost: 2 },
      random: loaded(8, 6, 2, 7),
    });
    expect(values(roll)).toEqual([6, 2, 7]);
    expect(roll.total).toBe(13);
  });

  it("leaves the dice of a later term as rolled, rerolled or raised", () => {
    const rerolled = rollDice("1d8+1d6+2", {
      lowDice: { atMost: 2 },
      random: loadedMixed([8, 1], [8, 7], [6, 1]),
    });
    expect(values(rerolled)).toEqual([1, 7, 1]);
    expect(rerolled.dice.map((die) => die.kept)).toEqual([false, true, true]);
    expect(rerolled.total).toBe(7 + 1 + 2);

    const raised = rollDice("1d8+1d6", {
      lowDice: { atMost: 2, as: 3 },
      random: loadedMixed([8, 1], [6, 1]),
    });
    expect(raised.dice.map((die) => die.counts)).toEqual([3, undefined]);
    expect(raised.total).toBe(3 + 1);
  });

  it("treats both copies of the first term on a critical and not a later one", () => {
    const roll = rollDice("1d8+1d6", {
      critical: true,
      lowDice: { atMost: 2, as: 3 },
      random: loadedMixed([8, 1], [8, 1], [6, 1], [6, 1]),
    });
    expect(roll.dice.map((die) => die.counts)).toEqual([3, 3, undefined, undefined]);
    expect(roll.total).toBe(3 + 1 + 3 + 1);
  });

  it("counts a low die as the raised number and keeps the value rolled", () => {
    const roll = rollDice("2d6+1", { lowDice: { atMost: 2, as: 3 }, random: loaded(6, 1, 4) });
    expect(values(roll)).toEqual([1, 4]);
    expect(roll.dice[0]?.counts).toBe(3);
    expect(roll.dice[1]?.counts).toBeUndefined();
    expect(roll.total).toBe(3 + 4 + 1);
  });
});

describe("rollDice criticalDice", () => {
  it("adds the dice once on a critical, after the doubled first term, and not on a normal roll", () => {
    const roll = rollDice("1d12+3", {
      critical: true,
      criticalDice: 2,
      random: loaded(12, 4, 5, 6, 7),
    });
    expect(values(roll)).toEqual([4, 5, 6, 7]);
    expect(roll.total).toBe(4 + 5 + 6 + 7 + 3);
    expect(rollDice("1d12+3", { criticalDice: 2, random: loaded(12, 4) }).dice).toHaveLength(1);
  });

  it("leaves a later term as rolled and gives the added dice the first term's faces", () => {
    const roll = rollDice("1d8+1d6", {
      critical: true,
      criticalDice: 1,
      random: loadedMixed([8, 1], [8, 2], [8, 3], [6, 4], [6, 5]),
    });
    expect(roll.dice.map(({ faces, value }) => [faces, value])).toEqual([
      [8, 1],
      [8, 2],
      [8, 3],
      [6, 4],
      [6, 5],
    ]);
  });
});

describe("rollDice criticalDice with the weapon's other rules", () => {
  it("rerolls or raises the added dice as the first term's own, under Great Weapon Fighting", () => {
    const rerolled = rollDice("1d12+3", {
      critical: true,
      criticalDice: 1,
      lowDice: { atMost: 2 },
      random: loaded(12, 6, 7, 1, 9),
    });
    expect(rerolled.dice.map(({ value, kept }) => [value, kept])).toEqual([
      [6, true],
      [7, true],
      [1, false],
      [9, true],
    ]);
    expect(rerolled.total).toBe(6 + 7 + 9 + 3);

    const raised = rollDice("1d12", {
      critical: true,
      criticalDice: 1,
      lowDice: { atMost: 2, as: 3 },
      random: loaded(12, 6, 7, 1),
    });
    expect(raised.dice.map((die) => die.counts)).toEqual([undefined, undefined, 3]);
    expect(raised.total).toBe(6 + 7 + 3);
  });

  it("still rolls the added dice on a maximum critical", () => {
    const roll = rollDice("1d12+3", {
      critical: true,
      maximumCritical: true,
      criticalDice: 2,
      random: loaded(12, 2, 1, 4, 5),
    });
    expect(values(roll)).toEqual([12, 1, 4, 5]);
    expect(roll.total).toBe(12 + 1 + 4 + 5 + 3);
  });
});

describe("rollDice d20 options", () => {
  it("rolls a third die on Elven Accuracy and keeps only the highest", () => {
    const roll = rollDice("1d20+5", {
      mode: "advantage",
      d20: { reason: "elven-accuracy", dice: 3 },
      random: loaded(20, 8, 19, 12),
    });
    expect(values(roll)).toEqual([8, 19, 12]);
    expect(kept(roll)).toEqual([19]);
    expect(roll.total).toBe(24);
    expect(roll.mode).toBe("advantage");
    expect(roll.reason).toBe("elven-accuracy");
  });

  it("rolls a die per Elven Accuracy count", () => {
    const roll = rollDice("1d20", {
      mode: "advantage",
      d20: { reason: "elven-accuracy", dice: 4 },
      random: loaded(20, 8, 19, 12, 3),
    });
    expect(values(roll)).toEqual([8, 19, 12, 3]);
    expect(kept(roll)).toEqual([19]);
  });

  it("rolls an extra die on Lucky and keeps the one the caller picks", () => {
    const random = () => loaded(20, 6, 17);
    const first = rollDice("1d20+1", { d20: { reason: "lucky", kept: 0 }, random: random() });
    expect(values(first)).toEqual([6, 17]);
    expect(kept(first)).toEqual([6]);
    expect(first.total).toBe(7);
    expect(first.mode).toBe("normal");
    expect(first.reason).toBe("lucky");

    expect(kept(rollDice("1d20", { d20: { reason: "lucky", kept: 1 }, random: random() }))).toEqual(
      [17],
    );
  });

  it("takes a Portent die in place of a roll without rolling", () => {
    const roll = rollDice("1d20+2", {
      d20: { reason: "portent", kept: 4 },
      random: () => {
        throw new Error("rolled");
      },
    });
    expect(roll.dice).toEqual([{ faces: 20, value: 4, kept: true, sign: 1 }]);
    expect(roll.total).toBe(6);
    expect(roll.mode).toBe("normal");
    expect(roll.reason).toBe("portent");
  });

  it("leaves plain advantage and a plain roll unchanged", () => {
    const roll = rollDice("1d20", { mode: "advantage", random: loaded(20, 8, 19) });
    expect(values(roll)).toEqual([8, 19]);
    expect(roll).not.toHaveProperty("reason");
    expect(rollDice("1d20", { random: loaded(20, 3) })).not.toHaveProperty("reason");
  });

  it.each(["1d8", "2d20", "2d20kh1", "1d20+1d4"])("rejects an option on %s", (notation) => {
    const options = { d20: { reason: "lucky", kept: 0 } } as const;
    expect(() => rollDice(notation, options)).toThrow(TypeError);
    expect(() => rollDice(notation, options)).toThrow(`"${notation}"`);
  });

  it("rejects an option with a critical", () => {
    expect(() => rollDice("1d20", { critical: true, d20: { reason: "lucky", kept: 0 } })).toThrow(
      /critical.*lucky.*"1d20"/,
    );
  });

  it("rejects an option paired with the wrong mode", () => {
    expect(() => rollDice("1d20", { d20: { reason: "elven-accuracy", dice: 3 } })).toThrow(
      /elven-accuracy needs advantage/,
    );
    expect(() =>
      rollDice("1d20", { mode: "advantage", d20: { reason: "portent", kept: 3 } }),
    ).toThrow(/portent needs normal/);
  });

  it.each([0, 21, 1.5])("rejects a Portent kept of %o", (kept) => {
    expect(() => rollDice("1d20", { d20: { reason: "portent", kept } })).toThrow(RangeError);
  });

  it.each([2, 21, 3.5])("rejects an Elven Accuracy count of %o", (dice) => {
    const options = { mode: "advantage", d20: { reason: "elven-accuracy", dice } } as const;
    expect(() => rollDice("1d20", options)).toThrow(RangeError);
  });

  it.each([2, -1, 0.5])("rejects a Lucky kept of %o", (kept) => {
    expect(() => rollDice("1d20", { d20: { reason: "lucky", kept: kept as 0 } })).toThrow(
      RangeError,
    );
  });
});
