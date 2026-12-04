import { describe, expect, it } from "vitest";
import { consumableEffect, maximumRoll } from "./consumableEffects.ts";

describe("maximumRoll", () => {
  it("totals each die at its highest face and adds the flat terms", () => {
    expect(maximumRoll("2d4+2")).toBe(10);
    expect(maximumRoll("10d4 + 20")).toBe(60);
    expect(maximumRoll("10")).toBe(10);
  });

  it("reads nothing from notation that subtracts or is not dice", () => {
    expect(maximumRoll("2d4-1")).toBeUndefined();
    expect(maximumRoll("2d4+x")).toBeUndefined();
  });
});

describe("consumableEffect", () => {
  it("records a healing potion in both editions' books and leaves another source unrecorded", () => {
    expect(consumableEffect({ name: "Potion of Healing", source: "DMG" })).toBe("heal");
    expect(consumableEffect({ name: "Potion of Healing", source: "XDMG" })).toBe("heal");
    expect(consumableEffect({ name: "Potion of Healing", source: "HB" })).toBeUndefined();
    expect(consumableEffect({ name: "Potion of Healing" })).toBeUndefined();
  });
});
