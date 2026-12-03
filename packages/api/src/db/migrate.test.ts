import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  characterDefinitionSchema,
  characterStateSchema,
  defaultCharacterState,
  PRESET_PAGES,
} from "@dnd/character";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { migrateCharacters, migrateHomebrew } from "./migrate.ts";

const CHARACTERS_MIGRATIONS = resolve(import.meta.dirname, "../../drizzle/characters");
const HOMEBREW_MIGRATIONS = resolve(import.meta.dirname, "../../drizzle/homebrew");

/**
 * A copy of `folder` holding the migrations up to and including `last`, so a test can put
 * a database through them alone and then hand the same database to `migrateCharacters`
 * or `migrateHomebrew` — the way a real upgrade reaches a backfill with existing rows
 * already in place, rather than on a database empty enough for it to be a no-op.
 */
function stageMigrationsThrough(last: string, folder = CHARACTERS_MIGRATIONS): string {
  const staged = mkdtempSync(join(tmpdir(), `migrations-${last}-`));
  mkdirSync(join(staged, "meta"));
  const journal = JSON.parse(readFileSync(join(folder, "meta/_journal.json"), "utf8"));
  const cut = journal.entries.findIndex((e: { tag: string }) => e.tag === last);
  const entries = journal.entries.slice(0, cut + 1);
  for (const { tag } of entries) {
    writeFileSync(join(staged, `${tag}.sql`), readFileSync(join(folder, `${tag}.sql`)));
  }
  writeFileSync(join(staged, "meta/_journal.json"), JSON.stringify({ ...journal, entries }));
  return staged;
}

/** A character row written straight to SQL, as one left over from an earlier schema. */
function insertBareCharacter(sqlite: Database.Database, id: string) {
  sqlite
    .prepare("INSERT INTO characters (id, name, edition, level, definition) VALUES (?, ?, ?, ?, ?)")
    .run(id, "Vex", "one", 1, "{}");
}

function tableNames(sqlite: Database.Database) {
  return sqlite
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
    .all()
    .map((row) => (row as { name: string }).name);
}

describe("migrations", () => {
  let workspace: string;
  let sqlite: Database.Database;

  beforeEach(() => {
    workspace = mkdtempSync(join(tmpdir(), "db-migrate-"));
  });

  afterEach(() => {
    // Windows keeps the file locked until the handle closes, and rmSync then fails.
    sqlite.close();
    rmSync(workspace, { recursive: true, force: true });
  });

  it("creates every table characters.ts defines", () => {
    sqlite = new Database(join(workspace, "characters.db"));
    migrateCharacters(drizzle(sqlite));

    expect(tableNames(sqlite)).toEqual(
      expect.arrayContaining([
        "characters",
        "character_state",
        "character_pages",
        "roll_log",
        "undo_log",
      ]),
    );
  });

  it("drops the overrides table, since an override lives in the definition", () => {
    sqlite = new Database(join(workspace, "characters.db"));
    migrateCharacters(drizzle(sqlite));

    expect(tableNames(sqlite)).not.toContain("field_overrides");
  });

  it("creates every table homebrew.ts defines", () => {
    sqlite = new Database(join(workspace, "homebrew.db"));
    migrateHomebrew(drizzle(sqlite));

    expect(tableNames(sqlite)).toEqual(
      expect.arrayContaining(["homebrew_items", "homebrew_spells"]),
    );
  });

  it("migrating twice is a no-op", () => {
    sqlite = new Database(join(workspace, "characters.db"));
    const db = drizzle(sqlite);
    migrateCharacters(db);
    const tables = tableNames(sqlite);

    expect(() => migrateCharacters(db)).not.toThrow();
    expect(tableNames(sqlite)).toEqual(tables);
  });

  it("backfills a default state for a character left over from before character_state existed", () => {
    sqlite = new Database(join(workspace, "characters.db"));
    const db = drizzle(sqlite);
    const staged = stageMigrationsThrough("0000_far_forge");
    migrate(db, { migrationsFolder: staged });
    rmSync(staged, { recursive: true, force: true });

    insertBareCharacter(sqlite, "1");

    migrateCharacters(db);

    const row = sqlite
      .prepare("SELECT state FROM character_state WHERE character_id = ?")
      .get("1") as { state: string } | undefined;
    expect(row && characterStateSchema.parse(JSON.parse(row.state))).toEqual(
      defaultCharacterState(),
    );
  });

  it("reads a state row left at 0 hit points as full, and leaves a hurt or dying one alone", () => {
    sqlite = new Database(join(workspace, "characters.db"));
    const db = drizzle(sqlite);
    const staged = stageMigrationsThrough("0004_shocking_the_spike");
    migrate(db, { migrationsFolder: staged });
    rmSync(staged, { recursive: true, force: true });

    const insertState = sqlite.prepare(
      "INSERT INTO character_state (character_id, state) VALUES (?, ?)",
    );
    for (const [id, current, failures] of [
      ["1", 0, 0],
      ["2", 4, 0],
      ["3", 0, 1],
    ] as const) {
      insertBareCharacter(sqlite, id);
      insertState.run(
        id,
        JSON.stringify({
          ...defaultCharacterState(),
          hitPoints: { current, temporary: 0 },
          deathSaves: { successes: 0, failures },
        }),
      );
    }

    migrateCharacters(db);

    const current = sqlite
      .prepare(
        "SELECT character_id AS id, json_extract(state, '$.hitPoints.current') AS current FROM character_state ORDER BY id",
      )
      .all();
    expect(current).toEqual([
      { id: "1", current: null },
      { id: "2", current: 4 },
      { id: "3", current: 0 },
    ]);
  });

  it("backfills the preset pages for a character left over from before character_pages existed", () => {
    sqlite = new Database(join(workspace, "characters.db"));
    const db = drizzle(sqlite);
    const staged = stageMigrationsThrough("0002_optimal_naoko");
    migrate(db, { migrationsFolder: staged });
    rmSync(staged, { recursive: true, force: true });

    insertBareCharacter(sqlite, "1");

    migrateCharacters(db);

    const rows = sqlite
      .prepare(
        "SELECT character_id AS characterId, slug, title, hidden, preset, blocks FROM character_pages ORDER BY position",
      )
      .all() as { hidden: number; preset: number; blocks: string }[];
    expect(
      rows.map((row) => ({
        ...row,
        hidden: row.hidden === 1,
        preset: row.preset === 1,
        blocks: JSON.parse(row.blocks),
      })),
    ).toEqual(PRESET_PAGES.map((page) => ({ ...page, characterId: "1", preset: true })));
  });

  it("backfills the identity presets after a character's own pages, moving a page the user wrote under one of their slugs", () => {
    sqlite = new Database(join(workspace, "characters.db"));
    const db = drizzle(sqlite);
    const staged = stageMigrationsThrough("0005_full_hit_points_for_new_characters");
    migrate(db, { migrationsFolder: staged });
    rmSync(staged, { recursive: true, force: true });

    const insertPage = sqlite.prepare(
      "INSERT INTO character_pages (character_id, slug, title, position, hidden, preset, blocks) VALUES (?, ?, ?, ?, 0, ?, ?)",
    );
    for (const id of ["1", "2"]) {
      insertBareCharacter(sqlite, id);
      insertPage.run(id, "stats", "Stats", 0, 1, '[{"kind":"section","section":"abilities"}]');
    }
    insertPage.run("1", "notes", "My notes", 1, 0, '[{"kind":"text","text":"Owes Sarth 10 gp"}]');

    migrateCharacters(db);

    const pages = (id: string) =>
      sqlite
        .prepare(
          "SELECT slug, title, position, preset, blocks FROM character_pages WHERE character_id = ? ORDER BY position",
        )
        .all(id) as {
        slug: string;
        title: string;
        position: number;
        preset: number;
        blocks: string;
      }[];
    // Later migrations remove Alignment, leaving its position empty, put Backstory where
    // Notes was, moving Notes down one, and put Combat then Companions after Stats, moving every
    // other page down two.
    const presets = [
      ["identity", 0],
      ["level", 1],
      ["backstory", 3],
      ["notes", 4],
    ] as const;
    const seeded = (from: number) =>
      presets.map(([slug, offset]) => ({
        slug,
        position: from + offset,
        preset: 1,
        blocks: PRESET_PAGES.find((page) => page.slug === slug)?.blocks,
      }));
    const shape = ({ slug, position, preset, blocks }: ReturnType<typeof pages>[number]) => ({
      slug,
      position,
      preset,
      blocks: JSON.parse(blocks),
    });

    const [stats, combat, companions, moved, ...added] = pages("1");
    expect(stats?.slug).toBe("stats");
    expect(combat?.slug).toBe("combat");
    expect(companions?.slug).toBe("companions");
    expect(moved).toMatchObject({ title: "My notes", position: 3, preset: 0 });
    expect(moved?.slug).toMatch(/^notes-[0-9a-f]{8}$/);
    expect(JSON.parse(moved?.blocks ?? "")).toEqual([{ kind: "text", text: "Owes Sarth 10 gp" }]);
    expect(added.map(shape)).toEqual(seeded(4));
    expect(pages("2").slice(3).map(shape)).toEqual(seeded(3));
  });

  it("names the race beside its subrace in a race summary saved before", () => {
    sqlite = new Database(join(workspace, "characters.db"));
    const db = drizzle(sqlite);
    const staged = stageMigrationsThrough("0007_drop_field_overrides");
    migrate(db, { migrationsFolder: staged });
    rmSync(staged, { recursive: true, force: true });

    const insert = sqlite.prepare(
      "INSERT INTO characters (id, name, edition, level, race_summary, class_summary, definition) VALUES (?, 'Vex', 'one', 1, ?, '', ?)",
    );
    const high = { name: "High", source: "PHB" };
    for (const [id, summary, definition] of [
      ["1", "High", { race: { name: "Elf", source: "PHB" }, subrace: high }],
      ["2", "High", { race: { homebrewId: "hb_07" }, subrace: high }],
      ["3", "Half-Elf", { race: { name: "Half-Elf", source: "PHB" } }],
    ] as const) {
      insert.run(id, summary, JSON.stringify(definition));
    }

    const through = stageMigrationsThrough("0008_race_summary_with_subrace");
    migrate(db, { migrationsFolder: through });
    rmSync(through, { recursive: true, force: true });

    expect(
      sqlite.prepare("SELECT race_summary AS summary FROM characters ORDER BY id").all(),
    ).toEqual([{ summary: "Elf (High)" }, { summary: "Homebrew (High)" }, { summary: "Half-Elf" }]);
  });

  it("drops the race and class summaries and keeps every character and the rows it owns", () => {
    sqlite = new Database(join(workspace, "characters.db"));
    sqlite.pragma("foreign_keys = ON");
    const db = drizzle(sqlite);
    const staged = stageMigrationsThrough("0013_character_portraits_previous");
    migrate(db, { migrationsFolder: staged });
    rmSync(staged, { recursive: true, force: true });

    const insert = sqlite.prepare(
      "INSERT INTO characters (id, name, edition, level, race_summary, class_summary, definition) VALUES (?, ?, 'one', ?, ?, ?, ?)",
    );
    const characters = [
      ["1", "Vex", 1, "Elf", "Wizard", { race: { name: "Elf", source: "XPHB" } }],
      ["2", "Nyx", 1, "Homebrew", "Homebrew", { race: { homebrewId: "hb_07" } }],
      ["3", "Ash", 2, "Human", "Wizard 1 / Fighter 1", { race: { name: "Human", source: "XPHB" } }],
    ] as const;
    const image = Buffer.from([1, 2, 3]);
    for (const [id, name, level, race, classes, definition] of characters) {
      insert.run(id, name, level, race, classes, JSON.stringify(definition));
      sqlite.prepare("INSERT INTO character_state (character_id, state) VALUES (?, '{}')").run(id);
      for (const table of ["character_portraits", "character_portraits_previous"]) {
        sqlite
          .prepare(
            `INSERT INTO ${table} (character_id, media_type, image) VALUES (?, 'image/png', ?)`,
          )
          .run(id, image);
      }
      sqlite
        .prepare(
          "INSERT INTO character_pages (character_id, slug, title, position, blocks) VALUES (?, 'notes', 'Notes', 0, '[]')",
        )
        .run(id);
      sqlite
        .prepare(
          "INSERT INTO roll_log (character_id, label, notation, result, detail) VALUES (?, 'Attack', '1d20', 12, '[12]')",
        )
        .run(id);
      sqlite
        .prepare(
          "INSERT INTO undo_log (character_id, previous_state, described_as) VALUES (?, '{}', 'Edit')",
        )
        .run(id);
    }
    const kept = "SELECT id, name, edition, level, definition FROM characters ORDER BY id";
    const before = sqlite.prepare(kept).all();

    migrateCharacters(db);

    const columns = sqlite
      .prepare("SELECT name FROM pragma_table_info('characters')")
      .all()
      .map((row) => (row as { name: string }).name);
    expect(columns).not.toContain("race_summary");
    expect(columns).not.toContain("class_summary");
    expect(sqlite.prepare(kept).all()).toEqual(before);
    for (const table of [
      "character_state",
      "character_portraits",
      "character_portraits_previous",
      "character_pages",
      "roll_log",
      "undo_log",
    ]) {
      const owners = sqlite
        .prepare(`SELECT DISTINCT character_id AS id FROM ${table} ORDER BY character_id`)
        .all();
      expect(owners, table).toEqual([{ id: "1" }, { id: "2" }, { id: "3" }]);
    }
  });

  it("drops the summaries from an empty characters table", () => {
    sqlite = new Database(join(workspace, "characters.db"));
    const db = drizzle(sqlite);
    const staged = stageMigrationsThrough("0013_character_portraits_previous");
    migrate(db, { migrationsFolder: staged });
    rmSync(staged, { recursive: true, force: true });

    migrateCharacters(db);

    expect(sqlite.prepare("SELECT COUNT(*) AS n FROM characters").get()).toEqual({ n: 0 });
  });

  it("reads every undo entry recorded before play state was undoable as a definition entry", () => {
    sqlite = new Database(join(workspace, "characters.db"));
    const db = drizzle(sqlite);
    const staged = stageMigrationsThrough("0015_every_hit_die_for_classic_characters");
    migrate(db, { migrationsFolder: staged });
    rmSync(staged, { recursive: true, force: true });
    insertBareCharacter(sqlite, "1");
    sqlite
      .prepare(
        "INSERT INTO undo_log (character_id, previous_state, described_as) VALUES ('1', '{}', 'Edit')",
      )
      .run();

    migrateCharacters(db);

    expect(sqlite.prepare("SELECT kind, described_as AS describedAs FROM undo_log").all()).toEqual([
      { kind: "definition", describedAs: "Edit" },
    ]);
  });

  it("removes the stock Alignment preset and keeps an edited one as the user's own page", () => {
    sqlite = new Database(join(workspace, "characters.db"));
    const db = drizzle(sqlite);
    const staged = stageMigrationsThrough("0008_race_summary_with_subrace");
    migrate(db, { migrationsFolder: staged });
    rmSync(staged, { recursive: true, force: true });

    const stock = '[{"kind":"section","section":"alignment"}]';
    const edited =
      '[{"kind":"section","section":"alignment"},{"kind":"text","text":"Oath of Ruin"}]';
    const insertPage = sqlite.prepare(
      "INSERT INTO character_pages (character_id, slug, title, position, hidden, preset, blocks) VALUES (?, ?, ?, ?, ?, 1, ?)",
    );
    for (const [id, title, hidden, blocks] of [
      ["1", "Alignment", 1, stock],
      ["2", "Alignment", 0, edited],
      ["3", "Creed", 0, stock],
    ] as const) {
      insertBareCharacter(sqlite, id);
      insertPage.run(id, "stats", "Stats", 0, 0, '[{"kind":"section","section":"abilities"}]');
      insertPage.run(id, "alignment", title, 1, hidden, blocks);
    }

    migrateCharacters(db);

    const pages = sqlite
      .prepare(
        "SELECT character_id AS id, slug, title, position, preset, blocks FROM character_pages WHERE slug NOT IN ('stats', 'backstory', 'combat', 'companions') ORDER BY character_id",
      )
      .all() as {
      id: string;
      slug: string;
      title: string;
      position: number;
      preset: number;
      blocks: string;
    }[];
    expect(
      pages.map(({ id, title, position, preset }) => ({ id, title, position, preset })),
    ).toEqual([
      { id: "2", title: "Alignment", position: 3, preset: 0 },
      { id: "3", title: "Creed", position: 3, preset: 0 },
    ]);
    for (const page of pages) expect(page.slug).toMatch(/^alignment-[0-9a-f]{8}$/);
    expect(pages.map((page) => page.blocks)).toEqual([edited, stock]);
  });

  it("backfills the Backstory preset just before Notes, moving a page the user wrote under its slug", () => {
    sqlite = new Database(join(workspace, "characters.db"));
    const db = drizzle(sqlite);
    const staged = stageMigrationsThrough("0009_remove_alignment_page");
    migrate(db, { migrationsFolder: staged });
    rmSync(staged, { recursive: true, force: true });

    const insertPage = sqlite.prepare(
      "INSERT INTO character_pages (character_id, slug, title, position, hidden, preset, blocks) VALUES (?, ?, ?, ?, 0, ?, ?)",
    );
    const text = '[{"kind":"text","text":"Raised by wolves"}]';
    for (const id of ["1", "2", "3"]) insertBareCharacter(sqlite, id);
    insertPage.run("1", "stats", "Stats", 0, 1, '[{"kind":"section","section":"abilities"}]');
    insertPage.run("1", "notes", "Notes", 1, 1, '[{"kind":"section","section":"notes"}]');
    insertPage.run("1", "backstory", "My story", 2, 0, text);
    insertPage.run("1", "loot", "Loot", 3, 0, "[]");
    insertPage.run("3", "loot", "Loot", 4, 0, "[]");

    migrateCharacters(db);

    const pages = (id: string) =>
      sqlite
        .prepare(
          "SELECT slug, title, position, preset, blocks FROM character_pages WHERE character_id = ? ORDER BY position",
        )
        .all(id) as { slug: string; title: string; position: number; preset: number }[];
    const backstory = {
      slug: "backstory",
      title: "Backstory",
      preset: 1,
      blocks: '[{"kind":"section","section":"backstory"}]',
    };
    const [stats, combat, companions, added, notes, moved, loot] = pages("1");
    expect(
      [stats, combat, companions, added, notes, moved, loot].map((page) => page?.position),
    ).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(combat?.slug).toBe("combat");
    expect(companions?.slug).toBe("companions");
    expect(added).toMatchObject(backstory);
    expect(notes).toMatchObject({ slug: "notes", preset: 1 });
    expect(moved).toMatchObject({ title: "My story", preset: 0, blocks: text });
    expect(moved?.slug).toMatch(/^backstory-[0-9a-f]{8}$/);
    expect(loot?.slug).toBe("loot");
    expect(pages("2").map(({ slug, position }) => ({ slug, position }))).toEqual([
      { slug: "combat", position: 0 },
      { slug: "companions", position: 1 },
      { slug: "backstory", position: 2 },
    ]);
    expect(pages("3").map(({ slug, position }) => ({ slug, position }))).toEqual([
      { slug: "combat", position: 0 },
      { slug: "companions", position: 1 },
      { slug: "loot", position: 6 },
      { slug: "backstory", position: 7 },
    ]);
  });

  it("backfills the Combat preset just after Stats, moving a page the user wrote under its slug", () => {
    sqlite = new Database(join(workspace, "characters.db"));
    const db = drizzle(sqlite);
    const staged = stageMigrationsThrough("0016_undo_play_state");
    migrate(db, { migrationsFolder: staged });
    rmSync(staged, { recursive: true, force: true });

    const insertPage = sqlite.prepare(
      "INSERT INTO character_pages (character_id, slug, title, position, hidden, preset, blocks) VALUES (?, ?, ?, ?, ?, ?, ?)",
    );
    const text = '[{"kind":"text","text":"Initiative order"}]';
    const abilities = '[{"kind":"section","section":"abilities"}]';
    for (const id of ["1", "2", "3"]) insertBareCharacter(sqlite, id);
    insertPage.run("1", "stats", "Stats", 0, 1, 1, abilities);
    insertPage.run("1", "combat", "Fight log", 1, 0, 0, text);
    insertPage.run("1", "loot", "Loot", 2, 0, 0, "[]");
    insertPage.run("2", "loot", "Loot", 0, 0, 0, "[]");
    insertPage.run("3", "stats", "Stats", 0, 1, 1, abilities);
    insertPage.run("3", "spells", "Spells", 1, 0, 1, '[{"kind":"section","section":"spells"}]');

    migrateCharacters(db);

    const pages = (id: string) =>
      sqlite
        .prepare(
          "SELECT slug, title, position, hidden, preset, blocks FROM character_pages WHERE character_id = ? ORDER BY position",
        )
        .all(id) as { slug: string; title: string; position: number; hidden: number }[];
    const combat = {
      slug: "combat",
      title: "Combat",
      hidden: 0,
      preset: 1,
      blocks: '[{"kind":"section","section":"combat"}]',
    };
    const [stats, added, companions, moved, loot] = pages("1");
    expect([stats, added, companions, moved, loot].map((page) => page?.position)).toEqual([
      0, 1, 2, 3, 4,
    ]);
    expect(stats?.slug).toBe("stats");
    expect(added).toMatchObject(combat);
    expect(companions?.slug).toBe("companions");
    expect(moved).toMatchObject({ title: "Fight log", preset: 0, blocks: text });
    expect(moved?.slug).toMatch(/^combat-[0-9a-f]{8}$/);
    expect(loot?.slug).toBe("loot");
    expect(pages("2").map(({ slug, position }) => ({ slug, position }))).toEqual([
      { slug: "combat", position: 0 },
      { slug: "companions", position: 1 },
      { slug: "loot", position: 2 },
    ]);
    expect(pages("3").map(({ slug, position }) => ({ slug, position }))).toEqual([
      { slug: "stats", position: 0 },
      { slug: "combat", position: 1 },
      { slug: "companions", position: 2 },
      { slug: "spells", position: 3 },
    ]);
  });

  it("backfills the Companions preset just after Combat, or Stats, moving a page the user wrote under its slug", () => {
    sqlite = new Database(join(workspace, "characters.db"));
    const db = drizzle(sqlite);
    const staged = stageMigrationsThrough("0017_backfill_combat_page");
    migrate(db, { migrationsFolder: staged });
    rmSync(staged, { recursive: true, force: true });

    const insertPage = sqlite.prepare(
      "INSERT INTO character_pages (character_id, slug, title, position, hidden, preset, blocks) VALUES (?, ?, ?, ?, ?, ?, ?)",
    );
    const text = '[{"kind":"text","text":"Wolf and hawk"}]';
    const abilities = '[{"kind":"section","section":"abilities"}]';
    const fighting = '[{"kind":"section","section":"combat"}]';
    for (const id of ["1", "2", "3", "4"]) insertBareCharacter(sqlite, id);
    insertPage.run("1", "stats", "Stats", 0, 0, 1, abilities);
    insertPage.run("1", "combat", "Combat", 1, 0, 1, fighting);
    insertPage.run("1", "companions", "Pets", 2, 0, 0, text);
    insertPage.run("1", "loot", "Loot", 3, 0, 0, "[]");
    insertPage.run("2", "stats", "Stats", 0, 0, 1, abilities);
    insertPage.run("2", "spells", "Spells", 1, 0, 1, '[{"kind":"section","section":"spells"}]');
    insertPage.run("3", "loot", "Loot", 0, 0, 0, "[]");
    insertPage.run("4", "loot", "Loot", 0, 0, 0, "[]");
    insertPage.run("4", "combat", "Fight", 1, 1, 1, fighting);

    migrateCharacters(db);

    const pages = (id: string) =>
      sqlite
        .prepare(
          "SELECT slug, title, position, hidden, preset, blocks FROM character_pages WHERE character_id = ? ORDER BY position",
        )
        .all(id) as { slug: string; title: string; position: number; hidden: number }[];
    const companions = {
      slug: "companions",
      title: "Companions",
      hidden: 0,
      preset: 1,
      blocks: '[{"kind":"section","section":"companions"}]',
    };
    const [stats, combat, added, moved, loot] = pages("1");
    expect([stats, combat, added, moved, loot].map((page) => page?.position)).toEqual([
      0, 1, 2, 3, 4,
    ]);
    expect(combat?.slug).toBe("combat");
    expect(added).toMatchObject(companions);
    expect(moved).toMatchObject({ title: "Pets", preset: 0, blocks: text });
    expect(moved?.slug).toMatch(/^companions-[0-9a-f]{8}$/);
    expect(loot?.slug).toBe("loot");
    const order = (id: string) => pages(id).map(({ slug, position }) => ({ slug, position }));
    expect(order("2")).toEqual([
      { slug: "stats", position: 0 },
      { slug: "companions", position: 1 },
      { slug: "spells", position: 2 },
    ]);
    expect(order("3")).toEqual([
      { slug: "companions", position: 0 },
      { slug: "loot", position: 1 },
    ]);
    expect(order("4")).toEqual([
      { slug: "loot", position: 0 },
      { slug: "combat", position: 1 },
      { slug: "companions", position: 2 },
    ]);
  });

  it("turns on every hit die for a classic definition that never set it, and changes nothing else", () => {
    sqlite = new Database(join(workspace, "characters.db"));
    sqlite.pragma("foreign_keys = ON");
    const db = drizzle(sqlite);
    const staged = stageMigrationsThrough("0014_drop_character_summaries");
    migrate(db, { migrationsFolder: staged });
    rmSync(staged, { recursive: true, force: true });

    const definition = (edition: string, houseRules?: object) => {
      const { houseRules: _, ...rest } = characterDefinitionSchema.parse({
        name: "Vex",
        edition,
        levels: [{ class: { name: "Fighter", source: "PHB" } }],
        race: { name: "Elf", source: "PHB" },
        background: { name: "Sage", source: "PHB" },
        abilityScores: { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 },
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
      });
      return JSON.stringify(houseRules ? { ...rest, houseRules } : rest);
    };
    const characters = [
      ["bare", definition("classic")],
      ["feats", definition("classic", { feats: true })],
      ["off", definition("classic", { everyHitDieOnLongRest: false })],
      ["on", definition("classic", { everyHitDieOnLongRest: true })],
      ["new", definition("one", { feats: true })],
    ] as const;
    const insertUndo = sqlite.prepare(
      "INSERT INTO undo_log (character_id, previous_state, described_as) VALUES (?, ?, 'Edit')",
    );
    for (const [id, stored] of characters) {
      sqlite
        .prepare(
          "INSERT INTO characters (id, name, edition, level, definition) VALUES (?, 'Vex', ?, 1, ?)",
        )
        .run(id, JSON.parse(stored).edition, stored);
      sqlite.prepare("INSERT INTO character_state (character_id, state) VALUES (?, '{}')").run(id);
      for (const table of ["character_portraits", "character_portraits_previous"]) {
        sqlite
          .prepare(
            `INSERT INTO ${table} (character_id, media_type, image) VALUES (?, 'image/png', ?)`,
          )
          .run(id, Buffer.from([1, 2, 3]));
      }
      sqlite
        .prepare(
          "INSERT INTO character_pages (character_id, slug, title, position, blocks) VALUES (?, 'notes', 'Notes', 0, '[]')",
        )
        .run(id);
      sqlite
        .prepare(
          "INSERT INTO roll_log (character_id, label, notation, result, detail) VALUES (?, 'Attack', '1d20', 12, '[12]')",
        )
        .run(id);
      insertUndo.run(id, stored);
    }
    insertUndo.run("bare", definition("classic", { everyHitDieOnLongRest: false }));
    insertUndo.run("new", definition("classic"));
    const untouched = [
      "character_state",
      "character_portraits",
      "character_portraits_previous",
      "roll_log",
    ];
    const rows = (table: string) => sqlite.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all();
    const before = Object.fromEntries(untouched.map((table) => [table, rows(table)]));
    const definitions = (query: string) =>
      (sqlite.prepare(query).all() as { stored: string }[]).map(({ stored }) => JSON.parse(stored));
    const stored = () => definitions("SELECT definition AS stored FROM characters ORDER BY rowid");
    const undone = () => definitions("SELECT previous_state AS stored FROM undo_log ORDER BY id");
    const [storedBefore, undoneBefore] = [stored(), undone()];

    migrateCharacters(db);

    const on = (saved: { houseRules?: object }) => ({
      ...saved,
      houseRules: { ...saved.houseRules, everyHitDieOnLongRest: true },
    });
    const [bare, feats, off, kept, fresh] = storedBefore;
    expect(stored()).toEqual([on(bare), on(feats), off, kept, fresh]);
    const [, , , , , bareOff, classicUnderNew] = undoneBefore;
    expect(undone()).toEqual([on(bare), on(feats), off, kept, fresh, bareOff, on(classicUnderNew)]);
    for (const saved of [...stored(), ...undone()]) {
      expect(() => characterDefinitionSchema.parse(saved)).not.toThrow();
    }
    for (const table of untouched) expect(rows(table), table).toEqual(before[table]);
  });

  it("renames all but the oldest of the homebrew items or spells one edition gives one name", () => {
    sqlite = new Database(join(workspace, "homebrew.db"));
    const db = drizzle(sqlite);
    const staged = stageMigrationsThrough("0004_motionless_vin_gonzales", HOMEBREW_MIGRATIONS);
    migrate(db, { migrationsFolder: staged });
    rmSync(staged, { recursive: true, force: true });

    const insert = sqlite.prepare(
      "INSERT INTO homebrew_items (id, name, edition, json, created_at) VALUES (?, ?, ?, ?, ?)",
    );
    const item = (id: string, name: string, edition: string, createdAt: number) =>
      insert.run(id, name, edition, JSON.stringify({ name, source: "HB" }), createdAt);
    item("b", "Sunblade", "one", 1);
    item("a", "sunblade", "one", 2);
    item("c", "Sunblade", "one", 2);
    item("d", "Sunblade", "classic", 3);
    const spell = sqlite.prepare(
      "INSERT INTO homebrew_spells (id, name, edition, level, school, json, created_at) VALUES (?, ?, ?, 0, 'V', '{}', ?)",
    );
    spell.run("s", "Zap", "one", 1);
    spell.run("t", "Zap", "one", 2);

    migrateHomebrew(db);

    const rows = sqlite.prepare("SELECT id, name, json FROM homebrew_items ORDER BY id").all() as {
      id: string;
      name: string;
      json: string;
    }[];
    expect(rows.map(({ id, name, json }) => ({ id, name, json: JSON.parse(json).name }))).toEqual([
      { id: "a", name: "sunblade (a)", json: "sunblade (a)" },
      { id: "b", name: "Sunblade", json: "Sunblade" },
      { id: "c", name: "Sunblade (c)", json: "Sunblade (c)" },
      { id: "d", name: "Sunblade", json: "Sunblade" },
    ]);
    expect(sqlite.prepare("SELECT name FROM homebrew_spells ORDER BY id").all()).toEqual([
      { name: "Zap" },
      { name: "Zap (t)" },
    ]);
  });

  it("renames all but the oldest of the homebrew races, backgrounds, feats or classes one edition gives one name", () => {
    sqlite = new Database(join(workspace, "homebrew.db"));
    const db = drizzle(sqlite);
    const staged = stageMigrationsThrough("0005_unique_homebrew_names", HOMEBREW_MIGRATIONS);
    migrate(db, { migrationsFolder: staged });
    rmSync(staged, { recursive: true, force: true });

    const tables = ["homebrew_races", "homebrew_backgrounds", "homebrew_feats"];
    for (const table of tables) {
      const insert = sqlite.prepare(
        `INSERT INTO ${table} (id, name, edition, json, created_at) VALUES (?, ?, ?, ?, ?)`,
      );
      for (const [id, name, edition, createdAt] of [
        ["b", "Wanderer", "one", 1],
        ["a", "wanderer", "one", 2],
        ["c", "Wanderer", "classic", 3],
      ] as const) {
        insert.run(id, name, edition, JSON.stringify({ name, source: "HB" }), createdAt);
      }
    }
    const klass = sqlite.prepare(
      "INSERT INTO homebrew_classes (id, name, edition, hit_die, json, created_at) VALUES (?, 'Warden', 'one', 10, '{}', ?)",
    );
    klass.run("w", 1);
    klass.run("x", 2);

    migrateHomebrew(db);

    for (const table of tables) {
      const rows = sqlite.prepare(`SELECT id, name, json FROM ${table} ORDER BY id`).all() as {
        id: string;
        name: string;
        json: string;
      }[];
      expect(rows.map(({ id, name, json }) => ({ id, name, json: JSON.parse(json).name }))).toEqual(
        [
          { id: "a", name: "wanderer (a)", json: "wanderer (a)" },
          { id: "b", name: "Wanderer", json: "Wanderer" },
          { id: "c", name: "Wanderer", json: "Wanderer" },
        ],
      );
    }
    expect(sqlite.prepare("SELECT name FROM homebrew_classes ORDER BY id").all()).toEqual([
      { name: "Warden" },
      { name: "Warden (x)" },
    ]);
  });

  it("adds a null mechanics column to the homebrew class and subclass features and changes no other row or column", () => {
    sqlite = new Database(join(workspace, "homebrew.db"));
    const db = drizzle(sqlite);
    const staged = stageMigrationsThrough("0016_homebrew_feature_effects", HOMEBREW_MIGRATIONS);
    migrate(db, { migrationsFolder: staged });
    rmSync(staged, { recursive: true, force: true });

    const json = JSON.stringify({ name: "Warden", source: "HB" });
    sqlite
      .prepare(
        "INSERT INTO homebrew_classes (id, name, edition, hit_die, json, created_at) VALUES ('c', 'Warden', 'one', 10, ?, 1)",
      )
      .run(json);
    sqlite
      .prepare(
        "INSERT INTO homebrew_subclasses (id, name, edition, class_id, json, created_at) VALUES ('s', 'Oak', 'one', 'c', ?, 2)",
      )
      .run(json);
    sqlite
      .prepare(
        "INSERT INTO homebrew_races (id, name, edition, json, created_at) VALUES ('r', 'Sylph', 'one', ?, 3)",
      )
      .run(json);
    sqlite
      .prepare(
        "INSERT INTO homebrew_subraces (id, name, edition, race_id, json, created_at) VALUES ('sr', 'Gale', 'one', 'r', ?, 4)",
      )
      .run(json);
    const entries = JSON.stringify(["Text."]);
    const classFeature = sqlite.prepare(
      "INSERT INTO homebrew_class_features (class_id, name, level, entries) VALUES ('c', ?, ?, ?)",
    );
    classFeature.run("Ward", 1, entries);
    classFeature.run("Bark", 3, entries);
    sqlite
      .prepare(
        "INSERT INTO homebrew_subclass_features (subclass_id, name, level, entries) VALUES ('s', 'Root', 3, ?)",
      )
      .run(entries);

    const tables = tableNames(sqlite).filter((name) => name.startsWith("homebrew_"));
    const dump = () =>
      Object.fromEntries(
        tables.map((table) => [table, sqlite.prepare(`SELECT * FROM ${table}`).all()]),
      );
    const before = dump();
    expect(before.homebrew_class_features).toHaveLength(2);

    migrateHomebrew(db);

    const after = dump();
    const added = ["homebrew_class_features", "homebrew_subclass_features"];
    for (const table of tables) {
      const expected = added.includes(table)
        ? (before[table] as object[]).map((row) => ({ ...row, mechanics: null }))
        : before[table];
      expect(after[table], table).toEqual(expected);
    }
    expect(tableNames(sqlite).filter((name) => name.startsWith("homebrew_"))).toEqual(tables);
    expect(() => migrateHomebrew(db)).not.toThrow();
    expect(dump()).toEqual(after);
  });
});
