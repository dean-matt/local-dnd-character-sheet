import { describe, expect, it } from "vitest";
import { beastShapeFacts } from "./index.ts";

describe("beastShapeFacts", () => {
  it("reads a beast's rating and the speeds it swims or flies with", () => {
    expect(
      beastShapeFacts({ type: "beast", cr: "1/4", speed: { walk: 10, fly: { number: 60 } } }),
    ).toEqual({ cr: "1/4", value: 0.25, swim: false, fly: true });
    expect(
      beastShapeFacts({ type: { type: "beast" }, cr: { cr: "2" }, speed: { swim: 40 } }),
    ).toEqual({ cr: "2", value: 2, swim: true, fly: false });
  });

  it("is null for another type, a swarm, or a beast with no rating", () => {
    expect(beastShapeFacts({ type: "monstrosity", cr: "1" })).toBeNull();
    expect(beastShapeFacts({ type: { type: "beast", swarmSize: "T" }, cr: "1/2" })).toBeNull();
    expect(beastShapeFacts({ type: "beast" })).toBeNull();
  });
});
