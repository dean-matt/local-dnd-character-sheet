import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type CharacterDefinition,
  type CharacterState,
  characterDefinitionSchema,
  defaultCharacterState,
  effectEnded,
  effectStarted,
  PRESET_PAGES,
  rageEnded,
  rageStarted,
} from "@dnd/character";
import Database from "better-sqlite3";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { characters, rollLog, undoLog } from "../db/characters.ts";
import { openDatabases } from "../db/client.ts";
import { publishDerivedFixture } from "../db/queries/contentFixture.ts";
import {
  deleteHomebrewRace,
  deleteHomebrewSubrace,
  insertHomebrewClass,
  insertHomebrewRace,
  insertHomebrewSubrace,
  updateHomebrewClass,
  updateHomebrewSubrace,
} from "../db/queries/homebrew.ts";
import { openTestDatabases } from "../db/testDatabases.ts";
import { charactersRoutes } from "./characters.ts";
import { pagesRoutes } from "./pages.ts";

const WARLOCK = { name: "Warlock", source: "XPHB" };

const baseDefinition = (overrides: Partial<CharacterDefinition> = {}): CharacterDefinition =>
  characterDefinitionSchema.parse({
    name: "Vex",
    edition: "one",
    levels: [{ class: WARLOCK }],
    race: { name: "Half-Elf", source: "XPHB" },
    background: { name: "Charlatan", source: "XPHB" },
    abilityScores: { str: 8, dex: 16, con: 14, int: 10, wis: 12, cha: 17 },
    proficiencies: {
      savingThrows: [],
      skills: [],
      armor: [],
      weapons: [],
      tools: [],
      languages: [],
    },
    inventory: [],
    spells: [],
    ...overrides,
  });

const json = (body: unknown) => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

describe("charactersRoutes", () => {
  let opened: ReturnType<typeof openTestDatabases>;
  let routes: ReturnType<typeof charactersRoutes>;

  beforeEach(() => {
    opened = openTestDatabases();
    routes = charactersRoutes(opened.charactersDb, () => {}, opened.homebrewDb, tmpdir());
  });

  afterEach(() => {
    opened.charactersDb.$client.close();
    opened.homebrewDb.$client.close();
  });

  it("lists no characters before any are created", async () => {
    const res = await routes.request("/characters");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([]);
  });

  it("creates a character, deriving name, level and edition from the definition", async () => {
    const res = await routes.request("/characters", json(baseDefinition()));
    expect(res.status).toBe(201);

    const body = await res.json();
    expect(body).toMatchObject({ name: "Vex", level: 1, edition: "one" });
    expect(typeof body.id).toBe("string");
  });

  it("stores a classic character's long rest as returning every hit die unless it says otherwise", async () => {
    const stored = async (definition: CharacterDefinition) =>
      (await (await routes.request("/characters", json(definition))).json()).definition.houseRules;

    expect(
      await stored(baseDefinition({ edition: "classic", houseRules: { feats: true } })),
    ).toEqual({ feats: true, everyHitDieOnLongRest: true });
    expect(
      await stored(
        baseDefinition({ edition: "classic", houseRules: { everyHitDieOnLongRest: false } }),
      ),
    ).toEqual({ everyHitDieOnLongRest: false });
    expect(await stored(baseDefinition({ houseRules: { feats: true } }))).toEqual({ feats: true });
  });

  it("summarizes race and class on every read, a catalog row by its name", async () => {
    await routes.request("/characters", json(baseDefinition()));

    const [listed] = await (await routes.request("/characters")).json();
    expect(listed).toMatchObject({ raceSummary: "Half-Elf", classSummary: "Warlock" });
  });

  it("names a homebrew race and class in the summaries, following a rename and a delete", async () => {
    insertHomebrewRace(opened.homebrewDb, "race-1", {
      name: "Fireborn",
      edition: "one",
      size: ["M"],
      speed: 30,
    });
    const warden = {
      name: "Warden",
      edition: "one" as const,
      hd: { number: 1 as const, faces: 10 },
    };
    insertHomebrewClass(opened.homebrewDb, "class-1", warden);
    await routes.request(
      "/characters",
      json(
        baseDefinition({
          race: { homebrewId: "race-1" },
          levels: [{ class: { homebrewId: "class-1" } }],
        }),
      ),
    );
    const listed = async () => (await (await routes.request("/characters")).json())[0];

    expect(await listed()).toMatchObject({ raceSummary: "Fireborn", classSummary: "Warden" });

    updateHomebrewClass(opened.homebrewDb, "class-1", { ...warden, name: "Sentinel" });
    expect(await listed()).toMatchObject({ classSummary: "Sentinel" });

    deleteHomebrewRace(opened.homebrewDb, "race-1");
    expect(await listed()).toMatchObject({ raceSummary: "Homebrew" });
  });

  it("names a homebrew subrace in the race summary, following a rename and a delete", async () => {
    const moon = {
      name: "Moon",
      edition: "one" as const,
      parent: { name: "Half-Elf", source: "XPHB" },
    };
    insertHomebrewSubrace(opened.homebrewDb, "subrace-1", moon);
    await routes.request(
      "/characters",
      json(baseDefinition({ subrace: { homebrewId: "subrace-1" } })),
    );
    const listed = async () => (await (await routes.request("/characters")).json())[0];

    expect(await listed()).toMatchObject({ raceSummary: "Half-Elf (Moon)" });

    updateHomebrewSubrace(opened.homebrewDb, "subrace-1", { ...moon, name: "Silver" });
    expect(await listed()).toMatchObject({ raceSummary: "Half-Elf (Silver)" });

    deleteHomebrewSubrace(opened.homebrewDb, "subrace-1");
    expect(await listed()).toMatchObject({ raceSummary: "Half-Elf (Homebrew)" });
  });

  it("rejects a definition missing a required field, naming which one failed", async () => {
    const { race: _race, ...withoutRace } = baseDefinition();
    const res = await routes.request("/characters", json(withoutRace));

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.success).toBe(false);
    const issues = JSON.parse(body.error.message);
    expect(issues).toContainEqual(expect.objectContaining({ path: ["race"] }));
  });

  it("reads a character it just created", async () => {
    const created = await (await routes.request("/characters", json(baseDefinition()))).json();

    const res = await routes.request(`/characters/${created.id}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(created);
  });

  it("404s reading, updating or deleting an id that does not exist", async () => {
    const getRes = await routes.request("/characters/missing");
    expect(getRes.status).toBe(404);
    expect(await getRes.json()).toEqual({ error: "No character with that id" });

    const putRes = await routes.request("/characters/missing", {
      ...json(baseDefinition()),
      method: "PUT",
    });
    expect(putRes.status).toBe(404);

    const deleteRes = await routes.request("/characters/missing", { method: "DELETE" });
    expect(deleteRes.status).toBe(404);
  });

  it("lists every created character", async () => {
    await routes.request("/characters", json(baseDefinition()));
    await routes.request("/characters", json(baseDefinition({ name: "Rian" })));

    const res = await routes.request("/characters");
    const body = await res.json();
    expect(body.map((row: { name: string }) => row.name).sort()).toEqual(["Rian", "Vex"]);
  });

  it("replaces a character's definition, following its class levels and name", async () => {
    const created = await (await routes.request("/characters", json(baseDefinition()))).json();

    const grown = baseDefinition({
      name: "Vex the Bold",
      levels: [{ class: WARLOCK }, { class: WARLOCK }],
    });
    const res = await routes.request(`/characters/${created.id}`, {
      ...json(grown),
      method: "PUT",
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ id: created.id, name: "Vex the Bold", level: 2 });
  });

  it("reads a stored total below its level's threshold as the threshold", async () => {
    const levels = Array.from({ length: 5 }, () => ({ class: WARLOCK }));
    const created = await (
      await routes.request("/characters", json(baseDefinition({ levels, experience: 0 })))
    ).json();

    const body = await (await routes.request(`/characters/${created.id}`)).json();
    expect(body.definition.experience).toBe(6500);
  });

  it("refuses a replace with 412 where the character was written after If-Unmodified-Since", async () => {
    const created = await (await routes.request("/characters", json(baseDefinition()))).json();
    const put = (since: string) =>
      routes.request(`/characters/${created.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", "If-Unmodified-Since": since },
        body: JSON.stringify(baseDefinition({ name: "Vex the Bold" })),
      });
    const earlier = new Date(Date.parse(created.updatedAt) - 1000).toUTCString();

    const stale = await put(earlier);
    expect(stale.status).toBe(412);
    expect(await stale.json()).toEqual({
      error: "The character changed since it was read; reload it",
    });
    expect(await (await routes.request(`/characters/${created.id}`)).json()).toEqual(created);

    expect((await put("yesterday")).status).toBe(400);

    const fresh = await put(new Date(created.updatedAt).toUTCString());
    expect(fresh.status).toBe(200);
    expect(await fresh.json()).toMatchObject({ name: "Vex the Bold" });
  });

  it("duplicates a character under a new id, and 404s for a miss", async () => {
    const created = await (await routes.request("/characters", json(baseDefinition()))).json();

    const res = await routes.request(`/characters/${created.id}/duplicate`, { method: "POST" });
    expect(res.status).toBe(201);
    const copy = await res.json();
    expect(copy).toMatchObject({ name: "Vex (copy)", level: 1 });
    expect(copy.id).not.toBe(created.id);
    expect((await routes.request(`/characters/${copy.id}`)).status).toBe(200);

    const miss = await routes.request("/characters/missing/duplicate", { method: "POST" });
    expect(miss.status).toBe(404);
  });

  it("deletes a character, after which it 404s", async () => {
    const created = await (await routes.request("/characters", json(baseDefinition()))).json();

    const res = await routes.request(`/characters/${created.id}`, { method: "DELETE" });
    expect(res.status).toBe(204);

    expect((await routes.request(`/characters/${created.id}`)).status).toBe(404);
  });

  it("snapshots the database while the character is still in it, and not for a miss", async () => {
    const created = await (await routes.request("/characters", json(baseDefinition()))).json();
    const seen: number[] = [];
    const backed = charactersRoutes(
      opened.charactersDb,
      () => {
        seen.push(opened.charactersDb.select().from(characters).all().length);
      },
      opened.homebrewDb,
      tmpdir(),
    );

    await backed.request("/characters/missing", { method: "DELETE" });
    expect(seen).toEqual([]);

    expect((await backed.request(`/characters/${created.id}`, { method: "DELETE" })).status).toBe(
      204,
    );
    expect(seen).toEqual([1]);
  });

  it("keeps the character when the snapshot fails", async () => {
    const created = await (await routes.request("/characters", json(baseDefinition()))).json();
    const failing = charactersRoutes(
      opened.charactersDb,
      () => {
        throw new Error("disk full");
      },
      opened.homebrewDb,
      tmpdir(),
    );

    const res = await failing.request(`/characters/${created.id}`, { method: "DELETE" });
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      error: "Could not back up characters.db, so nothing was deleted: disk full",
    });
    expect((await routes.request(`/characters/${created.id}`)).status).toBe(200);
  });

  it("reads the default state a character is created with", async () => {
    const created = await (await routes.request("/characters", json(baseDefinition()))).json();

    const res = await routes.request(`/characters/${created.id}/state`);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      characterId: created.id,
      state: defaultCharacterState(),
    });
  });

  it("replaces a character's state without touching its definition", async () => {
    const created = await (await routes.request("/characters", json(baseDefinition()))).json();

    const hurt = { ...defaultCharacterState(), hitPoints: { current: 4, temporary: 0 } };
    const res = await routes.request(`/characters/${created.id}/state`, {
      ...json(hurt),
      method: "PUT",
    });

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ characterId: created.id, state: hurt });

    const definition = await (await routes.request(`/characters/${created.id}`)).json();
    expect(definition).toEqual(created);
  });

  it("reads back the spell a character concentrates on as it was written", async () => {
    const created = await (await routes.request("/characters", json(baseDefinition()))).json();
    const concentrating = {
      ...defaultCharacterState(),
      concentration: { spell: { homebrewId: "hb-1" }, level: 4 },
    };

    const put = await routes.request(`/characters/${created.id}/state`, {
      ...json(concentrating),
      method: "PUT",
    });
    expect(put.status).toBe(200);

    const read = await (await routes.request(`/characters/${created.id}/state`)).json();
    expect(read.state).toEqual(concentrating);
  });

  it("404s reading or writing the state of an id that does not exist", async () => {
    const getRes = await routes.request("/characters/missing/state");
    expect(getRes.status).toBe(404);
    expect(await getRes.json()).toEqual({ error: "No character with that id" });

    const putRes = await routes.request("/characters/missing/state", {
      ...json(defaultCharacterState()),
      method: "PUT",
    });
    expect(putRes.status).toBe(404);
  });
});

describe("the character file", () => {
  let opened: ReturnType<typeof openTestDatabases>;
  let routes: ReturnType<typeof charactersRoutes>;
  let pages: ReturnType<typeof pagesRoutes>;

  beforeEach(() => {
    opened = openTestDatabases();
    routes = charactersRoutes(opened.charactersDb, () => {}, opened.homebrewDb, tmpdir());
    pages = pagesRoutes(opened.charactersDb);
  });

  afterEach(() => {
    opened.charactersDb.$client.close();
    opened.homebrewDb.$client.close();
  });

  const create = async (definition = baseDefinition()) =>
    (await routes.request("/characters", json(definition))).json();
  const exportOf = async (id: string) => (await routes.request(`/characters/${id}/export`)).json();
  const importFile = (file: unknown) => routes.request("/characters/import", json(file));

  it("carries definition, state and pages through an export and an import, under a new id", async () => {
    const created = await create();
    const hurt = { ...defaultCharacterState(), hitPoints: { current: 4, temporary: 2 } };
    await routes.request(`/characters/${created.id}/state`, { ...json(hurt), method: "PUT" });
    const grapple = { slug: "grapple", title: "Grapple", hidden: false, blocks: [] };
    const edited = [
      grapple,
      ...PRESET_PAGES.map((page) => ({ ...page, hidden: page.slug === "notes" })),
    ];
    await pages.request(`/characters/${created.id}/pages`, { ...json(edited), method: "PUT" });

    const exported = await exportOf(created.id);
    expect(exported).toMatchObject({ format: "local-dnd-character-sheet/character", version: 4 });
    expect(exported.state).toEqual(hurt);

    const res = await importFile(exported);
    expect(res.status).toBe(201);
    const imported = await res.json();
    expect(imported.id).not.toBe(created.id);
    expect(imported.definition).toEqual(created.definition);
    expect(await exportOf(imported.id)).toEqual(exported);

    const importedPages = await (await pages.request(`/characters/${imported.id}/pages`)).json();
    expect(importedPages.map((page: { preset: boolean }) => page.preset)).toEqual([
      false,
      ...PRESET_PAGES.map(() => true),
    ]);
  });

  it("carries a character whose presets the user deleted, every one, through an import", async () => {
    const created = await create();
    await pages.request(`/characters/${created.id}/pages`, { ...json([]), method: "PUT" });

    const res = await importFile(await exportOf(created.id));
    expect(res.status).toBe(201);
    const imported = await res.json();
    expect(await (await pages.request(`/characters/${imported.id}/pages`)).json()).toEqual([]);
  });

  it("creates a second character when one file is imported twice, leaving the first", async () => {
    const created = await create();
    const file = await exportOf(created.id);
    const first = await (await importFile(file)).json();
    const second = await (await importFile(file)).json();

    expect(second.id).not.toBe(first.id);
    const ids = (await (await routes.request("/characters")).json()).map(
      (row: { id: string }) => row.id,
    );
    expect(ids.sort()).toEqual([created.id, first.id, second.id].sort());
  });

  it("imports catalog and homebrew references that resolve against nothing as written", async () => {
    const created = await create(
      baseDefinition({
        levels: [{ class: WARLOCK, subclass: { name: "Renamed Patron", source: "XPHB" } }],
        background: { homebrewId: "not-here" },
      }),
    );
    const res = await importFile(await exportOf(created.id));

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.definition.levels[0].subclass).toEqual({ name: "Renamed Patron", source: "XPHB" });
    expect(body.definition.background).toEqual({ homebrewId: "not-here" });
  });

  it("refuses a file that fails the schema, naming the field and writing nothing", async () => {
    const file = await exportOf((await create()).id);
    const before = await (await routes.request("/characters")).json();
    file.definition.abilityScores.str = 31;

    const res = await importFile(file);
    expect(res.status).toBe(422);
    const { error } = await res.json();
    expect(error).toContain(
      "definition.abilityScores.str: A score is a whole number from 1 to 30.",
    );
    expect(await (await routes.request("/characters")).json()).toEqual(before);
  });

  it("404s exporting an id that does not exist", async () => {
    const res = await routes.request("/characters/missing/export");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "No character with that id" });
  });
});

describe("the undo log", () => {
  let opened: ReturnType<typeof openTestDatabases>;
  let routes: ReturnType<typeof charactersRoutes>;
  let id: string;

  const put = (definition: CharacterDefinition, headers: Record<string, string> = {}) => {
    const body = json(definition);
    return routes.request(`/characters/${id}`, {
      ...body,
      method: "PUT",
      headers: { ...body.headers, ...headers },
    });
  };
  const own = { "Undo-Entry": "own" };
  const withCha = (cha: number) =>
    baseDefinition({ abilityScores: { ...baseDefinition().abilityScores, cha } });
  const entries = async () =>
    (await (await routes.request(`/characters/${id}/undo`)).json()) as {
      id: number;
      describedAs: string;
      changes: string[];
    }[];
  const undo = () => routes.request(`/characters/${id}/undo`, { method: "POST" });

  beforeEach(async () => {
    opened = openTestDatabases();
    routes = charactersRoutes(opened.charactersDb, () => {}, opened.homebrewDb, tmpdir());
    id = (await (await routes.request("/characters", json(baseDefinition()))).json()).id;
  });

  afterEach(() => {
    vi.useRealTimers();
    opened.charactersDb.$client.close();
    opened.homebrewDb.$client.close();
  });

  it("starts empty, and an edit records what it replaced in words", async () => {
    expect(await entries()).toEqual([]);
    await put(withCha(18));
    expect(await entries()).toEqual([
      {
        id: expect.any(Number),
        describedAs: "Charisma 17 to 18",
        changes: ["Charisma 17 to 18"],
        changedAt: expect.any(String),
      },
    ]);
  });

  it("undoes an edition change as one entry, restoring the character exactly", async () => {
    const before = await (await routes.request(`/characters/${id}`)).json();
    const classic = baseDefinition({
      edition: "classic",
      levels: [{ class: { name: "Warlock", source: "PHB" }, rolled: 6 }],
      race: { name: "Half-Elf", source: "PHB" },
      background: { name: "Charlatan", source: "PHB" },
    });
    expect((await put(classic, own)).status).toBe(200);
    expect((await (await routes.request(`/characters/${id}`)).json()).edition).toBe("classic");
    expect(await entries()).toHaveLength(1);

    expect((await undo()).status).toBe(200);
    const after = await (await routes.request(`/characters/${id}`)).json();
    expect({ ...after, updatedAt: before.updatedAt }).toEqual(before);
    expect(await entries()).toEqual([]);
  });

  it("lists every change an entry holds, measured to the entry after it", async () => {
    const scores = { ...baseDefinition().abilityScores, str: 9, dex: 17, con: 15 };
    await put(baseDefinition({ name: "Nyx", abilityScores: scores }), own);
    await put(withCha(18), own);
    const [newest, older] = await entries();

    expect(older?.describedAs).toBe("Name Vex to Nyx, Strength 8 to 9 and 2 more changes");
    expect(older?.changes).toEqual([
      "Name Vex to Nyx",
      "Strength 8 to 9",
      "Dexterity 16 to 17",
      "Constitution 14 to 15",
    ]);
    expect(newest?.changes).toHaveLength(5);
  });

  it("merges a burst on one field into one entry, and splits on another field", async () => {
    for (const cha of [18, 19, 20]) await put(withCha(cha));
    expect((await entries()).map((e) => e.describedAs)).toEqual(["Charisma 17 to 20"]);

    await put(baseDefinition({ name: "Nyx", abilityScores: withCha(20).abilityScores }));
    expect((await entries()).map((e) => e.describedAs)).toEqual([
      "Name Vex to Nyx",
      "Charisma 17 to 20",
    ]);
  });

  it("drops the entry where a burst returns the field to where it started", async () => {
    await put(withCha(18));
    await put(withCha(17));
    expect(await entries()).toEqual([]);
  });

  it("starts a new entry once the burst pauses past the window", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    await put(withCha(18));
    vi.setSystemTime(new Date("2026-01-01T00:00:31Z"));
    await put(withCha(19));
    expect((await entries()).map((e) => e.describedAs)).toEqual([
      "Charisma 18 to 19",
      "Charisma 17 to 18",
    ]);
  });

  it("restores newest first through the definition write, then has nothing left", async () => {
    await put(withCha(18));
    await put(baseDefinition({ name: "Nyx", abilityScores: withCha(18).abilityScores }));

    const first = await undo();
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({ name: "Vex", definition: withCha(18) });

    await undo();
    const restored = await (await routes.request(`/characters/${id}`)).json();
    expect(restored.definition).toEqual(baseDefinition());

    const none = await undo();
    expect(none.status).toBe(409);
    expect(await none.json()).toEqual({ error: "Nothing to undo" });
  });

  it("keeps the newest 50 entries", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    for (let at = 1; at <= 55; at++) {
      vi.setSystemTime(new Date(Date.UTC(2026, 0, 1, 0, at)));
      await put(baseDefinition({ name: `Vex ${at}` }));
    }
    const kept = await entries();
    expect(kept).toHaveLength(50);
    expect(kept[0]?.describedAs).toBe("Name Vex 54 to Vex 55");
    expect(kept.at(-1)?.describedAs).toBe("Name Vex 5 to Vex 6");
    expect(opened.charactersDb.select().from(undoLog).all()).toHaveLength(50);
  });

  it("keeps each write sent as its own entry apart inside the window", async () => {
    await put(withCha(18), own);
    await put(withCha(19), own);
    await put(withCha(20));
    expect((await entries()).map((e) => e.describedAs)).toEqual([
      "Charisma 19 to 20",
      "Charisma 18 to 19",
      "Charisma 17 to 18",
    ]);
  });

  it("refuses an Undo-Entry value other than own", async () => {
    expect((await put(withCha(18), { "Undo-Entry": "merge" })).status).toBe(400);
    expect(await entries()).toEqual([]);
  });

  it("undoes each change to a level's hit point gain back to the gain before it", async () => {
    const withGain = (gain: object, departures: { field: string; note: string }[] = []) =>
      baseDefinition({
        levels: [{ class: WARLOCK }, { class: WARLOCK, ...gain }],
        experience: 300,
        departures,
      });
    const second = async () =>
      (await (await routes.request(`/characters/${id}`)).json()).definition;
    await put(withGain({}));
    await put(withGain({ rolled: 8 }), own);
    const noted = [{ field: "levels.1.rolled", note: "Level 2 gains 12 hit points" }];
    await put(withGain({ rolled: 12, typed: true }, noted), own);

    expect((await undo()).status).toBe(200);
    expect(await second()).toEqual(withGain({ rolled: 8 }));
    await undo();
    expect(await second()).toEqual(withGain({}));
  });

  it("drops a snapshot its schema rejects, so the next undo reaches the entry behind it", async () => {
    await put(withCha(18));
    opened.charactersDb
      .insert(undoLog)
      .values({ characterId: id, previousState: { name: "" }, describedAs: "Broken" })
      .run();

    const res = await undo();
    expect(res.status).toBe(422);
    expect((await res.json()).error).toMatch(/^Cannot restore "Broken", so it was dropped/);
    const current = await (await routes.request(`/characters/${id}`)).json();
    expect(current.definition).toEqual(withCha(18));
    expect((await entries()).map((e) => e.describedAs)).toEqual(["Charisma 17 to 18"]);
    expect((await undo()).status).toBe(200);
  });

  it("restores a merged burst to where it started", async () => {
    for (const cha of [18, 19, 20]) await put(withCha(cha));
    await undo();
    const restored = await (await routes.request(`/characters/${id}`)).json();
    expect(restored.definition).toEqual(baseDefinition());
  });

  it("records nothing over a stored definition its schema now refuses", async () => {
    opened.charactersDb
      .update(characters)
      .set({ definition: { name: "" } })
      .run();
    expect((await put(withCha(18))).status).toBe(200);
    expect(await entries()).toEqual([]);
  });

  describe("back to an earlier entry", () => {
    const undoTo = (body: object, headers: Record<string, string> = {}) => {
      const request = json(body);
      return routes.request(`/characters/${id}/undo`, {
        ...request,
        headers: { ...request.headers, ...headers },
      });
    };
    const read = async () => (await (await routes.request(`/characters/${id}`)).json()).definition;

    beforeEach(async () => {
      for (const cha of [18, 19, 20]) await put(withCha(cha), own);
    });

    it("restores that entry's snapshot in one write and drops it and every newer one", async () => {
      const [newest, middle] = await entries();
      const res = await undoTo({ to: middle?.id, newest: newest?.id });
      expect(res.status).toBe(200);
      expect(await read()).toEqual(withCha(18));
      expect((await entries()).map((e) => e.describedAs)).toEqual(["Charisma 17 to 18"]);
    });

    it("refuses where the log or the character moved on since the client read them", async () => {
      const [newest, , oldest] = await entries();
      await put(withCha(16), own);
      expect((await undoTo({ to: oldest?.id, newest: newest?.id })).status).toBe(412);

      const record = await (await routes.request(`/characters/${id}`)).json();
      const since = new Date(new Date(record.updatedAt).getTime() - 1000).toUTCString();
      const res = await undoTo({ to: oldest?.id }, { "If-Unmodified-Since": since });
      expect(res.status).toBe(412);
      expect(await res.json()).toEqual({
        error: "The character changed since its undo history was read",
      });
      expect(await read()).toEqual(withCha(16));
      expect(await entries()).toHaveLength(4);
    });

    it("409s an entry the log does not hold", async () => {
      const res = await undoTo({ to: 9999 });
      expect(res.status).toBe(409);
      expect(await res.json()).toEqual({ error: "No such undo entry" });
      expect(await entries()).toHaveLength(3);
    });

    it("drops a snapshot its schema rejects alone, keeping the entries after it", async () => {
      const [, middle] = await entries();
      opened.charactersDb
        .update(undoLog)
        .set({ previousState: { name: "" } })
        .where(eq(undoLog.id, middle?.id ?? 0))
        .run();
      expect((await undoTo({ to: middle?.id })).status).toBe(422);
      expect(await read()).toEqual(withCha(20));
      expect((await entries()).map((e) => e.describedAs)).toEqual([
        "Charisma 19 to 20",
        "Charisma 17 to 18",
      ]);
    });
  });

  describe("play state", () => {
    const putState = (state: CharacterState) =>
      routes.request(`/characters/${id}/state`, { ...json(state), method: "PUT" });
    const withHp = (current: number | null, temporary = 0) => {
      const state = defaultCharacterState();
      return { ...state, hitPoints: { current, temporary } };
    };
    const readState = async () =>
      (await (await routes.request(`/characters/${id}/state`)).json()).state;
    const readDefinition = async () =>
      (await (await routes.request(`/characters/${id}`)).json()).definition;

    it("records each change that changes something as its own entry, naming each field", async () => {
      await putState(withHp(12));
      await putState(withHp(5));
      await putState(withHp(5));
      expect(await entries()).toEqual([
        {
          id: expect.any(Number),
          describedAs: "Hit points 12 to 5",
          changes: ["Hit points 12 to 5"],
          changedAt: expect.any(String),
        },
        {
          id: expect.any(Number),
          describedAs: "Hit points full to 12",
          changes: ["Hit points full to 12"],
          changedAt: expect.any(String),
        },
      ]);
    });

    it("undoes a write that changed several fields, such as a rest, as one entry", async () => {
      const spent = {
        ...withHp(3, 4),
        hitDice: [{ die: 8 as const, total: 3, remaining: 1 }],
        deathSaves: { successes: 1, failures: 0 },
      };
      await putState(spent);
      await putState({ ...withHp(null), hitDice: [{ die: 8, total: 3, remaining: 3 }] });
      expect((await entries())[0]?.changes).toEqual([
        "Hit points 3 to full",
        "Temporary hit points 4 to 0",
        "d8 hit dice 1 of 3 to 3 of 3",
        "Death save successes 1 to 0",
      ]);

      expect((await undo()).status).toBe(200);
      expect(await readState()).toEqual(spent);
    });

    it("undoes a rage start, returning the use and clearing the rage, and an end, restoring the rage", async () => {
      const pool = {
        class: { name: "Barbarian", source: "PHB" },
        key: "rages",
        maximum: 3,
        expended: 0,
      };
      const before = { ...defaultCharacterState(), classResources: [pool] };
      const raging = rageStarted(before, pool);
      await putState(before);
      await putState(raging);
      await putState(rageEnded(raging));

      await undo();
      expect(await readState()).toEqual(raging);
      await undo();
      expect(await readState()).toEqual(before);
    });

    it("undoes the start and end of one of two effects of one name without merging them", async () => {
      const race = { name: "Keen Senses", key: "trait|homebrew|r|Keen Senses" };
      const subrace = { name: "Keen Senses", key: "trait|homebrew|r|1|Keen Senses" };
      const before = effectStarted(defaultCharacterState(), race);
      const both = effectStarted(before, subrace);
      await putState(before);
      await putState(both);
      await putState(effectEnded(both, race));
      expect(await readState()).toEqual({ ...defaultCharacterState(), activeEffects: [subrace] });

      await undo();
      expect(await readState()).toEqual(both);
      await undo();
      expect(await readState()).toEqual(before);
    });

    it("keeps one history with the definition, each undo restoring only its own kind", async () => {
      await putState(withHp(12));
      await put(withCha(18));
      await putState(withHp(5));
      expect((await entries()).map((e) => e.describedAs)).toEqual([
        "Hit points 12 to 5",
        "Charisma 17 to 18",
        "Hit points full to 12",
      ]);

      await undo();
      expect(await readState()).toEqual(withHp(12));
      expect(await readDefinition()).toEqual(withCha(18));
      await undo();
      expect(await readState()).toEqual(withHp(12));
      expect(await readDefinition()).toEqual(baseDefinition());
    });

    it("does not merge a definition edit into a state entry inside the window", async () => {
      await put(withCha(18));
      await putState(withHp(12));
      await put(withCha(19));
      expect(await entries()).toHaveLength(3);
    });

    it("undoes back to an entry across both kinds in one write", async () => {
      await putState(withHp(12));
      await put(withCha(18), own);
      await putState(withHp(5));
      await put(withCha(19), own);
      const log = await entries();
      const res = await routes.request(`/characters/${id}/undo`, {
        ...json({ to: log.at(-1)?.id, newest: log[0]?.id }),
      });
      expect(res.status).toBe(200);
      expect(await readState()).toEqual(defaultCharacterState());
      expect(await readDefinition()).toEqual(baseDefinition());
      expect(await entries()).toEqual([]);
    });

    it("refuses an undo where a state write landed since the client read the log", async () => {
      await putState(withHp(12));
      const [read] = await entries();
      await putState(withHp(5));
      const res = await routes.request(`/characters/${id}/undo`, {
        ...json({ to: read?.id, newest: read?.id }),
      });
      expect(res.status).toBe(412);
      expect(await readState()).toEqual(withHp(5));
    });

    it("shares the bound of 50 with definition entries", async () => {
      for (let at = 1; at <= 30; at++) await putState(withHp(at));
      for (let at = 1; at <= 25; at++) await put(baseDefinition({ name: `Vex ${at}` }), own);
      const kept = await entries();
      expect(kept).toHaveLength(50);
      expect(kept.at(-1)?.describedAs).toBe("Hit points 5 to 6");
    });

    it("drops a state snapshot its schema rejects, leaving the state as it was", async () => {
      await putState(withHp(12));
      opened.charactersDb
        .insert(undoLog)
        .values({ characterId: id, kind: "state", previousState: {}, describedAs: "Broken" })
        .run();
      expect((await undo()).status).toBe(422);
      expect(await readState()).toEqual(withHp(12));
      expect((await entries()).map((e) => e.describedAs)).toEqual(["Hit points full to 12"]);
    });
  });

  describe("a definition and a state edit together", () => {
    const putBoth = (body: unknown) =>
      routes.request(`/characters/${id}/definition-and-state`, { ...json(body), method: "PUT" });
    const state = { ...defaultCharacterState(), hitPoints: { current: 5, temporary: 0 } };
    const readState = async () =>
      (await (await routes.request(`/characters/${id}/state`)).json()).state;
    const readDefinition = async () =>
      (await (await routes.request(`/characters/${id}`)).json()).definition;
    const edited = baseDefinition({ name: "Vex the Bold" });

    it("lands both and lists one entry carrying every change", async () => {
      const res = await putBoth({ definition: edited, state });
      expect(res.status).toBe(200);
      expect(await readDefinition()).toEqual(edited);
      expect(await readState()).toEqual(state);
      const log = await entries();
      expect(log).toHaveLength(1);
      expect(log[0]?.changes).toHaveLength(2);
    });

    it("writes neither where the state is refused", async () => {
      const res = await putBoth({ definition: edited, state: {} });
      expect(res.status).toBe(400);
      expect(await readDefinition()).toEqual(baseDefinition());
      expect(await entries()).toEqual([]);
    });

    it("refuses with 412, writing neither, where the character changed since it was read", async () => {
      await put(withCha(18));
      const res = await routes.request(`/characters/${id}/definition-and-state`, {
        ...json({ definition: edited, state }),
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "If-Unmodified-Since": new Date(0).toUTCString(),
        },
      });
      expect(res.status).toBe(412);
      expect(await readState()).toEqual(defaultCharacterState());
    });

    it("undoes as one step, restoring both", async () => {
      await putBoth({ definition: edited, state });
      expect((await undo()).status).toBe(200);
      expect(await readDefinition()).toEqual(baseDefinition());
      expect(await readState()).toEqual(defaultCharacterState());
      expect(await entries()).toEqual([]);
    });

    it("restores both for a combined entry passed when undoing back past it", async () => {
      await put(withCha(18), own);
      await putBoth({ definition: edited, state });
      await put(withCha(19), own);
      const log = await entries();
      const res = await routes.request(`/characters/${id}/undo`, {
        ...json({ to: log.at(-1)?.id, newest: log[0]?.id }),
      });
      expect(res.status).toBe(200);
      expect(await readDefinition()).toEqual(baseDefinition());
      expect(await readState()).toEqual(defaultCharacterState());
      expect(await entries()).toEqual([]);
    });

    describe("with a roll", () => {
      const roll = {
        type: "attack",
        label: "Longbow",
        notation: "1d20+5",
        total: 17,
        dice: [{ faces: 20, value: 12, kept: true, sign: 1 }],
        modifier: 5,
        critical: false,
      };
      const rolls = () => opened.charactersDb.select().from(rollLog).all();

      it("logs the roll in the write and undoes it with the entry, leaving other rolls", async () => {
        opened.charactersDb
          .insert(rollLog)
          .values({ characterId: id, label: "Other", notation: "1d20", result: 3, detail: {} })
          .run();
        expect((await putBoth({ definition: edited, state, roll })).status).toBe(200);
        expect(rolls().map((r) => r.label)).toEqual(["Other", "Longbow"]);
        expect((await undo()).status).toBe(200);
        expect(rolls().map((r) => r.label)).toEqual(["Other"]);
        expect(await readState()).toEqual(defaultCharacterState());
      });

      it("deletes the roll when undoing back past its entry", async () => {
        await put(withCha(18), own);
        await putBoth({ definition: edited, state, roll });
        const log = await entries();
        await routes.request(`/characters/${id}/undo`, {
          ...json({ to: log.at(-1)?.id, newest: log[0]?.id }),
        });
        expect(rolls()).toEqual([]);
      });

      it("logs no roll where the write fails", async () => {
        expect((await putBoth({ definition: edited, state: {}, roll })).status).toBe(400);
        expect(rolls()).toEqual([]);
        expect(await entries()).toEqual([]);
      });

      it("logs no roll where the character changed since it was read", async () => {
        await put(withCha(18));
        const res = await routes.request(`/characters/${id}/definition-and-state`, {
          ...json({ definition: edited, state, roll }),
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            "If-Unmodified-Since": new Date(0).toUTCString(),
          },
        });
        expect(res.status).toBe(412);
        expect(rolls()).toEqual([]);
      });

      it("logs no roll over a stored definition its schema now refuses, as no entry could undo it", async () => {
        opened.charactersDb
          .update(characters)
          .set({ definition: { name: "" } })
          .run();
        expect((await putBoth({ definition: edited, state, roll })).status).toBe(200);
        expect(rolls()).toEqual([]);
        expect(await entries()).toEqual([]);
      });

      it("logs nothing for a write without a roll", async () => {
        await putBoth({ definition: edited, state });
        expect(rolls()).toEqual([]);
      });
    });

    it("counts toward the bound of 50", async () => {
      for (let at = 1; at <= 30; at++) {
        await putBoth({
          definition: baseDefinition({ name: `Vex ${at}` }),
          state: { ...state, hitPoints: { current: at, temporary: 0 } },
        });
      }
      for (let at = 1; at <= 25; at++) await put(baseDefinition({ name: `Wex ${at}` }), own);
      expect(await entries()).toHaveLength(50);
    });
  });

  it("404s listing or undoing for an id that does not exist", async () => {
    expect((await routes.request("/characters/missing/undo")).status).toBe(404);
    expect((await routes.request("/characters/missing/undo", { method: "POST" })).status).toBe(404);
  });
});

describe("importing a file that still carries custom skills", () => {
  let dataDir: string;
  let opened: ReturnType<typeof openDatabases>;
  let routes: ReturnType<typeof charactersRoutes>;

  beforeAll(() => {
    dataDir = mkdtempSync(join(tmpdir(), "import-custom-skills-"));
    publishDerivedFixture(dataDir, {
      lookups: [
        {
          kind: "skill",
          name: "Perception",
          source: "XPHB",
          edition: "one",
          json: JSON.stringify({ name: "Perception", source: "XPHB", ability: "wis" }),
        },
      ],
    });
  });

  afterAll(() => {
    rmSync(dataDir, { recursive: true, force: true });
  });

  // The import attaches homebrew.db by path, which an in-memory database has none of.
  let databases: string;

  beforeEach(() => {
    databases = mkdtempSync(join(tmpdir(), "import-databases-"));
    opened = openDatabases(databases);
    routes = charactersRoutes(opened.charactersDb, () => {}, opened.homebrewDb, dataDir);
  });

  afterEach(() => {
    opened.charactersDb.$client.close();
    opened.homebrewDb.$client.close();
    rmSync(databases, { recursive: true, force: true });
  });

  const legacyFile = async (customSkills: unknown[], overrides: Record<string, unknown> = {}) => {
    const created = await (await routes.request("/characters", json(baseDefinition()))).json();
    const file = await (await routes.request(`/characters/${created.id}/export`)).json();
    return { ...file, definition: { ...file.definition, customSkills, overrides } };
  };
  const importFile = (file: unknown) => routes.request("/characters/import", json(file));
  const homebrewRows = () =>
    opened.homebrewDb.$client
      .prepare("SELECT name, edition FROM homebrew_skills ORDER BY name")
      .all();

  it("holds each custom skill as a homebrew skill, with its level, flat number and override", async () => {
    const res = await importFile(
      await legacyFile(
        [
          { name: "Juggling", ability: "dex", level: "expertise" },
          { name: "Perception", flat: 3, level: "proficient" },
        ],
        { "customSkills.Perception.modifier": 9 },
      ),
    );

    expect(res.status).toBe(201);
    const { definition } = await res.json();
    expect(definition).not.toHaveProperty("customSkills");
    expect(definition.proficiencies.skills).toEqual([
      { ref: { name: "Juggling", source: "HB" }, level: "expertise" },
      { ref: { name: "Perception (2)", source: "HB" }, level: "proficient", flat: 3 },
    ]);
    expect(definition.overrides).toEqual({ "skills.Perception (2)|HB.modifier": 9 });
    expect(homebrewRows()).toEqual([
      { name: "Juggling", edition: "one" },
      { name: "Perception (2)", edition: "one" },
    ]);
  });

  it("numbers around a name live homebrew already holds", async () => {
    opened.homebrewDb.$client
      .prepare(
        "INSERT INTO homebrew_skills (id, name, edition, json) VALUES ('x', 'Perception (2)', 'one', ?)",
      )
      .run(JSON.stringify({ name: "Perception (2)", source: "HB", ability: "int" }));

    const res = await importFile(
      await legacyFile([{ name: "Perception", ability: "str", level: "none" }]),
    );

    expect((await res.json()).definition.proficiencies.skills).toEqual([
      { ref: { name: "Perception (3)", source: "HB" }, level: "none" },
    ]);
  });

  it("imports a file carrying only an empty customSkills without reading the catalog", async () => {
    const bare = charactersRoutes(opened.charactersDb, () => {}, opened.homebrewDb, tmpdir());
    const created = await (await bare.request("/characters", json(baseDefinition()))).json();
    const file = await (await bare.request(`/characters/${created.id}/export`)).json();

    const res = await bare.request(
      "/characters/import",
      json({ ...file, definition: { ...file.definition, customSkills: [] } }),
    );

    expect(res.status).toBe(201);
    expect((await res.json()).definition).not.toHaveProperty("customSkills");
  });

  it("writes nothing when entries need a missing catalog, then serves on", async () => {
    const bare = charactersRoutes(opened.charactersDb, () => {}, opened.homebrewDb, tmpdir());
    const file = await legacyFile([{ name: "Juggling", ability: "dex", level: "none" }]);
    const before = await (await routes.request("/characters")).json();

    expect((await bare.request("/characters/import", json(file))).status).toBe(500);

    expect(await (await routes.request("/characters")).json()).toEqual(before);
    expect(homebrewRows()).toEqual([]);
    expect((await importFile(file)).status).toBe(201);
    expect(
      (await importFile(await legacyFile([{ name: "Sailing", ability: "wis", level: "none" }])))
        .status,
    ).toBe(201);
  });

  it("refuses with a 409, writing nothing, while another program holds the databases open", async () => {
    const file = await legacyFile([{ name: "Sailing", ability: "wis", level: "none" }]);
    const other = new Database(join(databases, "characters.db"));
    other.prepare("SELECT count(*) FROM characters").get();
    try {
      const res = await importFile(file);

      expect(res.status).toBe(409);
      expect((await res.json()).error).toMatch(/Another program has the databases open/);
    } finally {
      other.close();
    }
    expect(homebrewRows()).toEqual([]);
    expect((await importFile(file)).status).toBe(201);
  });

  it("refuses a converted definition that fails the schema, writing nothing", async () => {
    const file = await legacyFile([{ name: "Juggling", ability: "dex", level: "none" }]);
    file.definition.abilityScores.str = 31;

    const res = await importFile(file);

    expect(res.status).toBe(422);
    expect(homebrewRows()).toEqual([]);
  });

  it("refuses a file whose customSkills is not a list", async () => {
    const file = await legacyFile([]);
    file.definition.customSkills = "Juggling";

    const res = await importFile(file);

    expect(res.status).toBe(422);
    expect(homebrewRows()).toEqual([]);
  });

  it("exports a file without customSkills, which imports unconverted", async () => {
    const created = await (await routes.request("/characters", json(baseDefinition()))).json();
    const file = await (await routes.request(`/characters/${created.id}/export`)).json();

    expect(file.definition).not.toHaveProperty("customSkills");
    expect((await importFile(file)).status).toBe(201);
    expect(homebrewRows()).toEqual([]);
  });
});
