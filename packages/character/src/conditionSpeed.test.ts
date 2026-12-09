import { describe, expect, it } from "vitest";
import { proneMovement } from "./conditionSpeed.ts";

const PRONE = [{ name: "Prone" }];
const CRAWL = "Prone: crawling costs 1 extra foot per foot, 2 in difficult terrain.";

describe("proneMovement", () => {
  it("names crawling and standing up at half the speed in classic words", () => {
    expect(proneMovement(PRONE, "classic", 30)).toBe(
      `${CRAWL} Standing up costs 15 ft., half your speed, and ends Prone.`,
    );
  });

  it("names righting yourself at half the Speed rounded down in 2024 words", () => {
    expect(proneMovement(PRONE, "one", 25)).toBe(
      `${CRAWL} Righting yourself costs 12 ft., half your Speed rounded down, and ends Prone.`,
    );
  });

  it("says a speed of 0 cannot stand up, in either edition", () => {
    expect(proneMovement(PRONE, "classic", 0)).toBe(`${CRAWL} You can't stand up at speed 0.`);
    expect(proneMovement(PRONE, "one", 0)).toBe(`${CRAWL} You can't right yourself at Speed 0.`);
  });

  it("says nothing once Prone is removed", () => {
    expect(proneMovement([{ name: "Restrained" }], "one", 30)).toBeUndefined();
  });
});
