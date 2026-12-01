import { describe, expect, it } from "vitest";
import { beastShapeFacts, monsterHitPoints } from "./index.ts";

describe("beastShapeFacts", () => {
  it("reads a beast's rating and the speeds it swims or flies with", () => {
    expect(
      beastShapeFacts({
        type: "beast",
        size: ["T"],
        cr: "1/4",
        hp: { average: 1, formula: "1d4 - 1" },
        speed: { walk: 10, fly: { number: 60 } },
      }),
    ).toEqual({ cr: "1/4", value: 0.25, hp: 1, size: "tiny", swim: false, fly: true });
    expect(
      beastShapeFacts({
        type: { type: "beast" },
        size: ["S", "M"],
        cr: { cr: "2" },
        hp: { special: "10" },
        speed: { swim: 40 },
      }),
    ).toEqual({ cr: "2", value: 2, hp: 10, size: "medium", swim: true, fly: false });
  });

  it("is null for another type, a swarm, or a beast with no rating, no plain hit points or no size", () => {
    const hp = { average: 5 };
    expect(beastShapeFacts({ type: "beast", cr: "1", hp })).toBeNull();
    expect(beastShapeFacts({ type: "monstrosity", size: ["M"], cr: "1", hp })).toBeNull();
    expect(
      beastShapeFacts({ type: { type: "beast", swarmSize: "T" }, size: ["M"], cr: "1/2", hp }),
    ).toBeNull();
    expect(beastShapeFacts({ type: "beast", size: ["M"], hp })).toBeNull();
    expect(
      beastShapeFacts({ type: "beast", size: ["M"], cr: "1", hp: { special: "5 + your level" } }),
    ).toBeNull();
    expect(beastShapeFacts({ type: "beast", size: ["M"], cr: "1" })).toBeNull();
  });
});

describe("monsterHitPoints", () => {
  it("reads the average, or a special that prints only a number", () => {
    expect(monsterHitPoints({ hp: { average: 157, formula: "15d12 + 60" } })).toBe(157);
    expect(monsterHitPoints({ hp: { special: "10" } })).toBe(10);
  });

  it("is null where no plain number is printed", () => {
    expect(
      monsterHitPoints({ hp: { special: "40 + 10 for each spell level above 4th" } }),
    ).toBeNull();
    expect(monsterHitPoints({})).toBeNull();
    expect(monsterHitPoints(null)).toBeNull();
  });
});
