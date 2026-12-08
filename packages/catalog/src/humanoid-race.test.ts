import { describe, expect, it } from "vitest";
import { humanoidRaces } from "./index.ts";

describe("humanoidRaces", () => {
  it("keeps each race once, lowercase and sorted", () => {
    expect(humanoidRaces(["orc", "Gnoll", "elf", "orc"])).toEqual(["elf", "gnoll", "orc"]);
  });

  it("leaves out a class, a template and a stand-in for any race", () => {
    expect(
      humanoidRaces(["human", "wizard", "Cleric", "shapechanger", "half-dragon", "any race"]),
    ).toEqual(["human"]);
  });
});
