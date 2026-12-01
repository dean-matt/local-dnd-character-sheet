import { describe, expect, it } from "vitest";
import { beastShapeFacts } from "./index.ts";

describe("beastShapeFacts", () => {
  it("reads a beast's rating and the speeds it swims or flies with", () => {
    expect(
      beastShapeFacts({
        type: "beast",
        cr: "1/4",
        hp: { average: 1, formula: "1d4 - 1" },
        speed: { walk: 10, fly: { number: 60 } },
      }),
    ).toEqual({ cr: "1/4", value: 0.25, hp: 1, swim: false, fly: true });
    expect(
      beastShapeFacts({
        type: { type: "beast" },
        cr: { cr: "2" },
        hp: { special: "10" },
        speed: { swim: 40 },
      }),
    ).toEqual({ cr: "2", value: 2, hp: 10, swim: true, fly: false });
  });

  it("is null for another type, a swarm, or a beast with no rating or no plain hit points", () => {
    const hp = { average: 5 };
    expect(beastShapeFacts({ type: "monstrosity", cr: "1", hp })).toBeNull();
    expect(beastShapeFacts({ type: { type: "beast", swarmSize: "T" }, cr: "1/2", hp })).toBeNull();
    expect(beastShapeFacts({ type: "beast", hp })).toBeNull();
    expect(
      beastShapeFacts({ type: "beast", cr: "1", hp: { special: "5 + your level" } }),
    ).toBeNull();
    expect(beastShapeFacts({ type: "beast", cr: "1" })).toBeNull();
  });
});
