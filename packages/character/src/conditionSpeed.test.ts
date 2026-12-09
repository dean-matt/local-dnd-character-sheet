import { describe, expect, it } from "vitest";
import { proneMovement } from "./conditionSpeed.ts";

const PRONE = [{ name: "Prone" }];
const CRAWL = { label: "Crawl", value: "2 ft. per ft. (3 in difficult terrain)" };

describe("proneMovement", () => {
  it("costs half the speed, rounded down, to stand up, and a foot extra per foot to crawl", () => {
    expect(proneMovement(25, PRONE)).toEqual([{ label: "Stand up", value: "12 ft." }, CRAWL]);
  });

  it("says a speed of 0 cannot stand up", () => {
    expect(proneMovement(0, PRONE)).toEqual([{ label: "Stand up", value: "can't" }, CRAWL]);
  });

  it("names nothing once Prone is removed", () => {
    expect(proneMovement(30, [{ name: "Restrained" }])).toEqual([]);
  });
});
