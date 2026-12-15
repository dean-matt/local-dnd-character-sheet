import { maxHitPoints } from "@dnd/character";
import { describe, expect, it } from "vitest";
import { levelTermParts } from "./levelTerm.ts";

describe("levelTermParts", () => {
  it("reads each level's parts from the labels maxHitPoints gives", () => {
    const { terms } = maxHitPoints(
      [
        { die: 10 },
        { die: 10, rolled: 4 },
        { die: 6, rolled: 9, typed: true },
        { die: 6, rolled: 1 },
      ],
      -1,
    );
    expect(terms?.map(levelTermParts)).toEqual([
      { level: 1, die: 10, face: 10, con: -1, floored: false },
      { level: 2, die: 10, face: 4, con: -1, floored: false },
      { level: 3, die: 6, face: 9, con: -1, floored: false },
      { level: 4, die: 6, face: 1, con: -1, floored: true },
    ]);
  });

  it("reads nothing from a label in another shape", () => {
    expect(levelTermParts({ label: "Tough" })).toBeUndefined();
  });
});
