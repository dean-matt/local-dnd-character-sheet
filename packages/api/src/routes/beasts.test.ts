import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { publishSearchFixture } from "../db/queries/contentFixture.ts";
import { beastsRoutes } from "./beasts.ts";

const monster = (name: string, source: string, edition: string, json: object) => ({
  type: "monster",
  name,
  source,
  qualifier: "",
  edition,
  json: JSON.stringify({ name, source, size: ["M"], hp: { average: 11 }, ...json }),
  rendered_text: name,
});

const ENTITIES = [
  monster("Wolf", "MM", "classic", { type: "beast", cr: "1/4", speed: { walk: 40 } }),
  monster("Wolf", "XMM", "one", { type: "beast", cr: "1/4", speed: { walk: 40 } }),
  monster("Crocodile", "MM", "classic", { type: "beast", cr: "1/2", speed: { swim: 30 } }),
  monster("Giant Eagle", "MM", "classic", { type: "beast", cr: "1", speed: { fly: 80 } }),
  monster("Owl", "MM", "classic", { type: "beast", cr: "0", speed: { fly: 60 } }),
  monster("Brown Bear", "MM", "classic", { type: { type: "beast" }, size: ["L"], cr: "1" }),
  monster("Swarm of Rats", "MM", "classic", { type: { type: "beast", swarmSize: "T" }, cr: "1/4" }),
  monster("Imp", "MM", "classic", { type: "fiend", cr: "1" }),
  monster("Cat", "PHB", "classic", { type: "beast", cr: "0", hp: { average: 2 } }),
  monster("Traxigor", "BGDIA", "classic", { type: "beast", cr: "0", hp: undefined }),
];

describe("beastsRoutes", () => {
  let dataDir: string;
  let routes: ReturnType<typeof beastsRoutes>;

  beforeAll(() => {
    dataDir = mkdtempSync(join(tmpdir(), "beasts-routes-"));
    publishSearchFixture(dataDir, { entities: ENTITIES });
    routes = beastsRoutes(dataDir);
  });

  afterAll(() => {
    rmSync(dataDir, { recursive: true, force: true });
  });

  const names = async (query: string) => {
    const res = await routes.request(`/beasts?${query}`);
    expect(res.status).toBe(200);
    const { items } = await res.json();
    return items.map(({ name }: { name: string }) => name);
  };

  it("lists the beasts of one edition within the rating, leaving out swimmers and fliers", async () => {
    const res = await routes.request("/beasts?edition=classic&maxCr=0.25&swim=false&fly=false");
    expect(await res.json()).toEqual({
      items: [
        { name: "Cat", source: "PHB", cr: "0", hp: 2 },
        { name: "Wolf", source: "MM", cr: "1/4", hp: 11 },
      ],
    });
  });

  it("lets a swimmer and a flier in where the limits allow, and never a swarm, another type or a beast with no plain hit points", async () => {
    expect(await names("edition=classic&maxCr=1&swim=true&fly=true")).toEqual([
      "Brown Bear",
      "Cat",
      "Crocodile",
      "Giant Eagle",
      "Owl",
      "Wolf",
    ]);
  });

  it("leaves out a beast larger than the size named", async () => {
    expect(await names("edition=classic&maxCr=1&swim=true&fly=true&maxSize=medium")).toEqual([
      "Cat",
      "Crocodile",
      "Giant Eagle",
      "Owl",
      "Wolf",
    ]);
  });

  it("leaves out an excluded source", async () => {
    expect(await names("edition=classic&maxCr=0&swim=false&fly=false&exclude=PHB")).toEqual([]);
  });

  it("requires the limits", async () => {
    const res = await routes.request("/beasts?edition=classic");
    expect(res.status).toBe(400);
  });
});
