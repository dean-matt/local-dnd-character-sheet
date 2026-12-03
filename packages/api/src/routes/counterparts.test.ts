import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CounterpartQuery } from "@dnd/catalog";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { publishCounterpartsFixture } from "../db/queries/contentFixture.ts";
import { counterpartsRoutes } from "./counterparts.ts";

const reprinted = (...uids: string[]) => JSON.stringify({ reprintedAs: uids });

describe("counterpartsRoutes", () => {
  let dataDir: string;
  let routes: ReturnType<typeof counterpartsRoutes>;

  beforeAll(() => {
    dataDir = mkdtempSync(join(tmpdir(), "counterparts-routes-"));
    publishCounterpartsFixture(dataDir, {
      classes: [
        { name: "Fighter", source: "PHB", edition: "classic" },
        { name: "Fighter", source: "XPHB", edition: "one" },
      ],
      subclasses: [
        {
          name: "Champion",
          source: "PHB",
          edition: "classic",
          short_name: "Champion",
          class_name: "Fighter",
          class_source: "PHB",
        },
        {
          name: "Champion",
          source: "PHB",
          edition: "classic",
          short_name: "Champion",
          class_name: "Fighter",
          class_source: "XPHB",
        },
        {
          name: "Champion",
          source: "XPHB",
          edition: "one",
          short_name: "Champion",
          class_name: "Fighter",
          class_source: "XPHB",
        },
      ],
      races: [
        { name: "Elf", source: "AAG", edition: "classic" },
        { name: "Elf", source: "PHB", edition: "classic", json: reprinted("Elf|XPHB") },
        { name: "Elf", source: "LFL", edition: "one", json: reprinted("Elf|XPHB") },
        { name: "Elf", source: "XPHB", edition: "one" },
        { name: "Dwarf", source: "PHB", edition: "classic" },
        { name: "Gnome", source: "MPMM", edition: "classic" },
        { name: "Gnome", source: "XPHB", edition: "one" },
        { name: "Gnome", source: "AAG", edition: "one" },
        { name: "Owlin", source: "SCC", edition: "classic" },
        { name: "Owlin", source: "SCC2", edition: "one" },
        { name: "Owlin", source: "BMT", edition: "one" },
      ],
      feats: [
        {
          name: "Archery",
          source: "XPHB",
          edition: "one",
          json: JSON.stringify({ category: "FS" }),
        },
        { name: "Alert", source: "XPHB", edition: "one", json: JSON.stringify({ category: "O" }) },
      ],
      optionalFeatures: [
        {
          name: "Archery",
          source: "PHB",
          edition: "classic",
          json: JSON.stringify({ featureType: ["FS:F", "FS:R"] }),
        },
        {
          name: "Alert",
          source: "PHB",
          edition: "classic",
          json: JSON.stringify({ featureType: ["EI"] }),
        },
      ],
      items: [
        { name: "Longsword", source: "PHB", edition: "classic", kind: "baseitem" },
        { name: "Longsword", source: "XPHB", edition: "one", kind: "baseitem" },
      ],
      lookups: [
        { kind: "skill", qualifier: "", name: "Stealth", source: "PHB", edition: "classic" },
        { kind: "skill", qualifier: "", name: "Stealth", source: "XPHB", edition: "one" },
      ],
    });
    routes = counterpartsRoutes(dataDir);
  });

  afterAll(() => rmSync(dataDir, { recursive: true, force: true }));

  const find = async (edition: string, refs: CounterpartQuery[]) => {
    const res = await routes.request("/counterparts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ edition, refs }),
    });
    expect(res.status).toBe(200);
    return ((await res.json()) as { refs: unknown[] }).refs;
  };

  it("answers each reference with the row of its name under the edition, null where none", async () => {
    expect(
      await find("one", [
        { type: "class", name: "Fighter", source: "PHB" },
        { type: "item", name: "longsword", source: "PHB" },
        { type: "skill", name: "Stealth", source: "PHB" },
        { type: "race", name: "Dwarf", source: "PHB" },
      ]),
    ).toEqual([
      { name: "Fighter", source: "XPHB" },
      { name: "Longsword", source: "XPHB" },
      { name: "Stealth", source: "XPHB" },
      null,
    ]);
  });

  it("takes the reprint over another book of the same name, in either direction", async () => {
    expect(await find("one", [{ type: "race", name: "Elf", source: "PHB" }])).toEqual([
      { name: "Elf", source: "XPHB" },
    ]);
    expect(await find("classic", [{ type: "race", name: "Elf", source: "XPHB" }])).toEqual([
      { name: "Elf", source: "PHB" },
    ]);
  });

  it("finds a subclass under the edition's class, not the classic row a 2024 class also offers", async () => {
    expect(
      await find("one", [{ type: "subclass", name: "Champion", source: "PHB", parent: "Fighter" }]),
    ).toEqual([{ name: "Champion", source: "XPHB" }]);
    expect(
      await find("classic", [
        { type: "subclass", name: "Champion", source: "XPHB", parent: "Fighter" },
      ]),
    ).toEqual([{ name: "Champion", source: "PHB" }]);
  });

  it("takes a core book over another, then the first source in order", async () => {
    expect(
      await find("one", [
        { type: "race", name: "Gnome", source: "MPMM" },
        { type: "race", name: "Owlin", source: "SCC" },
      ]),
    ).toEqual([
      { name: "Gnome", source: "XPHB" },
      { name: "Owlin", source: "BMT" },
    ]);
  });

  it("finds a fighting style in the other edition's list, and nothing for another option", async () => {
    expect(
      await find("one", [
        { type: "optionalFeature", name: "Archery", source: "PHB" },
        { type: "optionalFeature", name: "Alert", source: "PHB" },
      ]),
    ).toEqual([{ name: "Archery", source: "XPHB", as: "feat" }, null]);
    expect(await find("classic", [{ type: "feat", name: "Archery", source: "XPHB" }])).toEqual([
      { name: "Archery", source: "PHB", as: "optionalFeature", featureTypes: ["FS:F", "FS:R"] },
    ]);
  });
});
