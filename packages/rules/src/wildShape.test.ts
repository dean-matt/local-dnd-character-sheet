import { describe, expect, it } from "vitest";
import { beastShapeAllowed, beastShapeLimits } from "./index.ts";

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

describe("beastShapeAllowed", () => {
  const limits = { maxCr: 1 / 2, swim: true, fly: false };

  it("allows a beast within the rating and speeds", () => {
    expect(beastShapeAllowed(limits, { cr: 1 / 2, swim: true, fly: false })).toBe(true);
  });

  it("refuses a higher rating or a flying speed", () => {
    expect(beastShapeAllowed(limits, { cr: 1, swim: false, fly: false })).toBe(false);
    expect(beastShapeAllowed(limits, { cr: 0, swim: false, fly: true })).toBe(false);
  });
});
