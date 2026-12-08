import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { publishSearchFixture } from "../db/queries/contentFixture.ts";
import { humanoidRacesRoutes } from "./humanoid-races.ts";

const monster = (name: string, edition: string, type: unknown) => ({
  type: "monster",
  name,
  source: "MM",
  qualifier: "",
  edition,
  json: JSON.stringify({ name, source: "MM", type }),
  rendered_text: name,
});

const ENTITIES = [
  monster("Orc", "classic", { type: "humanoid", tags: ["orc"] }),
  monster("Orc Warrior", "one", { type: "humanoid", tags: ["orc"] }),
  monster("Drow Elite Warrior", "classic", {
    type: "humanoid",
    tags: [{ tag: "elf", prefix: "Drow" }],
  }),
  monster("Archmage", "classic", { type: "humanoid", tags: ["any race", "wizard"] }),
  monster("Bandit", "classic", { type: "humanoid" }),
  monster("Bugbear", "classic", "humanoid"),
  monster("Imp", "classic", { type: "fiend", tags: ["devil", "shapechanger"] }),
];

describe("humanoidRacesRoutes", () => {
  let dataDir: string;

  beforeAll(() => {
    dataDir = mkdtempSync(join(tmpdir(), "humanoid-races-routes-"));
    publishSearchFixture(dataDir, { entities: ENTITIES });
  });

  afterAll(() => {
    rmSync(dataDir, { recursive: true, force: true });
  });

  it("lists the races the catalog's humanoids are tagged with, from both editions", async () => {
    const res = await humanoidRacesRoutes(dataDir).request("/humanoid-races");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ items: ["elf", "orc"] });
  });
});
