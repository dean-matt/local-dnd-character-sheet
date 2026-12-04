import { describe, expect, it } from "vitest";
import { beastShapeAllowed, beastShapeLimits, formDamage, wildShapeForms } from "./index.ts";

describe("beastShapeLimits", () => {
  it("allows no shape below 2nd level", () => {
    expect(beastShapeLimits(1, false)).toBeNull();
  });

  it.each([
    [2, { maxCr: 1 / 4, swim: false, fly: false }],
    [3, { maxCr: 1 / 4, swim: false, fly: false }],
    [4, { maxCr: 1 / 2, swim: true, fly: false }],
    [8, { maxCr: 1, swim: true, fly: true }],
    [20, { maxCr: 1, swim: true, fly: true }],
  ])("reads the Beast Shapes table at level %i", (level, limits) => {
    expect(beastShapeLimits(level, false)).toEqual(limits);
  });

  it.each([
    [2, { maxCr: 1, swim: false, fly: false }],
    [5, { maxCr: 1, swim: true, fly: false }],
    [6, { maxCr: 2, swim: true, fly: false }],
    [9, { maxCr: 3, swim: true, fly: true }],
    [20, { maxCr: 6, swim: true, fly: true }],
  ])("reads Circle Forms at level %i", (level, limits) => {
    expect(beastShapeLimits(level, true)).toEqual(limits);
  });
});

describe("wildShapeForms", () => {
  it("allows no shape below 2nd level", () => {
    expect(wildShapeForms(1, false)).toBeNull();
  });

  it.each([
    [2, { maxCr: 1 / 4, swim: true, fly: false, known: 4, temporary: 2 }],
    [4, { maxCr: 1 / 2, swim: true, fly: false, known: 6, temporary: 4 }],
    [7, { maxCr: 1 / 2, swim: true, fly: false, known: 6, temporary: 7 }],
    [8, { maxCr: 1, swim: true, fly: true, known: 8, temporary: 8 }],
  ])("reads the Beast Shapes table at level %i", (level, forms) => {
    expect(wildShapeForms(level, false)).toEqual(forms);
  });

  it.each([
    [3, { maxCr: 1, swim: true, fly: false, known: 4, temporary: 9 }],
    [8, { maxCr: 2, swim: true, fly: true, known: 8, temporary: 24 }],
    [20, { maxCr: 6, swim: true, fly: true, known: 8, temporary: 60 }],
  ])("reads Circle Forms at level %i", (level, forms) => {
    expect(wildShapeForms(level, true)).toEqual(forms);
  });
});

describe("beastShapeAllowed", () => {
  const limits = { maxCr: 1 / 2, swim: true, fly: false };

  it("allows a beast within the rating and speeds", () => {
    expect(beastShapeAllowed(limits, { cr: 1 / 2, size: "large", swim: true, fly: false })).toBe(
      true,
    );
  });

  it("refuses a higher rating or a flying speed", () => {
    expect(beastShapeAllowed(limits, { cr: 1, size: "medium", swim: false, fly: false })).toBe(
      false,
    );
    expect(beastShapeAllowed(limits, { cr: 0, size: "medium", swim: false, fly: true })).toBe(
      false,
    );
  });

  it("refuses a beast larger than the size the limits cap", () => {
    const capped = { ...limits, maxSize: "medium" as const };
    expect(beastShapeAllowed(capped, { cr: 0, size: "medium", swim: false, fly: false })).toBe(
      true,
    );
    expect(beastShapeAllowed(capped, { cr: 0, size: "large", swim: false, fly: false })).toBe(
      false,
    );
  });
});

describe("formDamage", () => {
  it("takes damage from temporary hit points first, then the form", () => {
    expect(formDamage({ current: 11, temporary: 3 }, 5)).toEqual({
      hitPoints: { current: 9, temporary: 0 },
      excess: 0,
    });
  });

  it("carries the damage past the form over, and none at exactly 0", () => {
    expect(formDamage({ current: 1, temporary: 0 }, 10)).toEqual({
      hitPoints: { current: 0, temporary: 0 },
      excess: 9,
    });
    expect(formDamage({ current: 4, temporary: 0 }, 4).excess).toBe(0);
  });

  it("refuses a negative amount", () => {
    expect(() => formDamage({ current: 4, temporary: 0 }, -1)).toThrow(RangeError);
  });
});
