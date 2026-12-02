import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { publishSearchFixture } from "../db/queries/contentFixture.ts";
import { summonsRoutes } from "./summons.ts";

const monster = (name: string, source: string, edition: string, json: object) => ({
  type: "monster",
  name,
  source,
  qualifier: "",
  edition,
  json: JSON.stringify({ name, source, ...json }),
  rendered_text: name,
});

const ENTITIES = [
  monster("Bestial Spirit", "TCE", "classic", { summonedBySpell: "Summon Beast|TCE" }),
  monster("Bestial Spirit (Air)", "TCE", "classic", { summonedBySpell: "Summon Beast|TCE" }),
  monster("Bestial Spirit", "XPHB", "one", { summonedBySpell: "Summon Beast|XPHB" }),
  monster("Reaper Spirit", "BMT", "classic", { summonedBySpell: "Spirit of Death|BMT" }),
  monster("Wolf", "MM", "classic", {}),
];

describe("summonsRoutes", () => {
  let dataDir: string;
  let routes: ReturnType<typeof summonsRoutes>;

  beforeAll(() => {
    dataDir = mkdtempSync(join(tmpdir(), "summons-routes-"));
    publishSearchFixture(dataDir, { entities: ENTITIES });
    routes = summonsRoutes(dataDir);
  });

  afterAll(() => {
    rmSync(dataDir, { recursive: true, force: true });
  });

  it("lists the monsters that name the spell of that source, versions among them", async () => {
    const res = await routes.request("/summons?spell=Summon%20Beast&source=TCE");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      items: [
        { name: "Bestial Spirit", source: "TCE" },
        { name: "Bestial Spirit (Air)", source: "TCE" },
      ],
    });
  });

  it("ignores case, as upstream writes the spell in either", async () => {
    const res = await routes.request("/summons?spell=spirit%20of%20death&source=bmt");
    expect(await res.json()).toEqual({ items: [{ name: "Reaper Spirit", source: "BMT" }] });
  });

  it("lists none for a spell that summons no stat block, and requires the spell", async () => {
    const res = await routes.request("/summons?spell=Fireball&source=PHB");
    expect(await res.json()).toEqual({ items: [] });
    expect((await routes.request("/summons?source=PHB")).status).toBe(400);
  });
});
