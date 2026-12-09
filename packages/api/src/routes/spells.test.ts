import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { HomebrewSpellInput } from "@dnd/catalog";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { publishSpellLists, publishSpells } from "../db/queries/contentFixture.ts";
import { insertHomebrewSpell } from "../db/queries/homebrew.ts";
import { openTestDatabases } from "../db/testDatabases.ts";
import { spellsRoutes } from "./spells.ts";

const FIREBALL = {
  name: "Fireball",
  source: "PHB",
  edition: "classic",
  level: 3 as const,
  school: "V",
  concentration: 0 as const,
  ritual: 0 as const,
  json: JSON.stringify({
    name: "Fireball",
    source: "PHB",
    level: 3,
    school: "V",
    duration: [{ type: "instant" }],
  }),
};

const GOODBERRY_ONE = {
  name: "Goodberry",
  source: "XPHB",
  edition: "one",
  level: 1,
  school: "C",
  concentration: 0 as const,
  ritual: 0 as const,
  json: JSON.stringify({
    name: "Goodberry",
    source: "XPHB",
    level: 1,
    school: "C",
    duration: [{ type: "instant" }],
  }),
};

const acidSplash = (overrides: Partial<HomebrewSpellInput> = {}): HomebrewSpellInput => ({
  name: "Acid Splash",
  edition: "one",
  level: 0,
  school: "C",
  duration: [{ type: "instant" }],
  ...overrides,
});

describe("spellsRoutes", () => {
  let dataDir: string;
  let opened: ReturnType<typeof openTestDatabases>;
  let routes: ReturnType<typeof spellsRoutes>;

  beforeAll(() => {
    dataDir = mkdtempSync(join(tmpdir(), "spells-routes-"));
    publishSpells(dataDir, [FIREBALL, GOODBERRY_ONE]);
  });

  afterAll(() => {
    rmSync(dataDir, { recursive: true, force: true });
  });

  beforeEach(() => {
    opened = openTestDatabases();
    routes = spellsRoutes(dataDir, opened.homebrewDb);
  });

  afterEach(() => {
    opened.charactersDb.$client.close();
    opened.homebrewDb.$client.close();
  });

  describe("list", () => {
    it("requires an edition", async () => {
      const res = await routes.request("/spells");
      expect(res.status).toBe(400);
    });

    it("returns only spells of the requested edition, with the bound in the body", async () => {
      const res = await routes.request("/spells?edition=classic");
      expect(res.status).toBe(200);

      const body = await res.json();
      expect(body).toMatchObject({ total: 1, limit: 50, offset: 0 });
      expect(body.items).toEqual([expect.objectContaining({ name: "Fireball", source: "PHB" })]);
    });

    it("merges a homebrew spell of the same edition into the list, distinguishable by id", async () => {
      insertHomebrewSpell(opened.homebrewDb, "1", acidSplash());

      const res = await routes.request("/spells?edition=one");
      const body = await res.json();

      expect(body.items).toEqual([
        expect.objectContaining({ id: "1", name: "Acid Splash" }),
        expect.objectContaining({ name: "Goodberry", source: "XPHB" }),
      ]);
      expect(body.items[1].id).toBeUndefined();
      expect(body.items[0].source).toBeUndefined();
    });

    it("does not return a homebrew spell of a different edition", async () => {
      insertHomebrewSpell(opened.homebrewDb, "1", acidSplash({ edition: "classic" }));

      const res = await routes.request("/spells?edition=one");
      const body = await res.json();
      expect(body.items).toEqual([expect.objectContaining({ name: "Goodberry" })]);
    });

    it("bounds the page by limit and offset", async () => {
      const res = await routes.request("/spells?edition=classic&limit=1&offset=1");
      const body = await res.json();
      expect(body).toMatchObject({ items: [], total: 1, limit: 1, offset: 1 });
    });
  });

  describe("read", () => {
    it("reads a catalog spell by name and source", async () => {
      const res = await routes.request(`/spells/${encodeURIComponent("Fireball")}/PHB`);
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ name: "Fireball", source: "PHB", level: 3 });
    });

    it("404s a name and source no row holds", async () => {
      const res = await routes.request("/spells/Nonexistent/PHB");
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ error: "No spell with that name and source" });
    });

    it("round-trips a name containing a literal slash", async () => {
      const slashDir = mkdtempSync(join(dataDir, "slash-"));
      routes = spellsRoutes(slashDir, opened.homebrewDb);
      publishSpells(slashDir, [
        FIREBALL,
        {
          ...FIREBALL,
          name: "Antipathy/Sympathy",
          json: JSON.stringify({
            name: "Antipathy/Sympathy",
            source: "PHB",
            level: 8,
            school: "E",
            duration: [{ type: "instant" }],
          }),
        },
      ]);

      const res = await routes.request(`/spells/${encodeURIComponent("Antipathy/Sympathy")}/PHB`);
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ name: "Antipathy/Sympathy" });
    });
  });
});

const MAGIC_INITIATE = {
  name: "Magic Initiate",
  source: "XPHB",
  additionalSpells: ["Cleric", "Wizard"].map((cls) => ({
    name: `${cls} Spells`,
    innate: { _: { daily: { "1": [{ choose: `level=1|class=${cls}` }] } } },
    known: { _: [{ choose: `level=0|class=${cls}`, count: 2 }] },
  })),
};

const COLD_CASTER = {
  name: "Cold Caster",
  source: "FRHoF",
  additionalSpells: [
    { known: { _: ["light#c"] } },
    { known: { _: ["bless", "shield"] } },
    { known: { _: [{ choose: "level=0|class=Wizard" }] } },
  ],
};

describe("spellsRoutes, choosing spells", () => {
  let dataDir: string;
  let opened: ReturnType<typeof openTestDatabases>;
  let routes: ReturnType<typeof spellsRoutes>;

  const spell = (name: string, level: number) => ({
    ...FIREBALL,
    name,
    level,
    json: JSON.stringify({ name, source: "PHB", level, school: "V" }),
  });
  const grant = (spell_name: string, level: number, chosen: 0 | 1 = 0, block = -1) => ({
    spell_name,
    spell_source: "PHB",
    granted_by: "subclasses",
    name: "Eldritch Knight",
    source: "PHB",
    parent_name: "Fighter",
    parent_source: "PHB",
    block,
    chosen,
    level,
  });

  const initiate = {
    granted_by: "feats",
    name: "Magic Initiate",
    source: "XPHB",
    parent_name: "",
    parent_source: "",
  };

  const coldCaster = { ...initiate, name: "Cold Caster", source: "FRHoF" };

  beforeAll(() => {
    dataDir = mkdtempSync(join(tmpdir(), "spells-choosing-"));
    publishSpellLists(dataDir, {
      feats: [
        {
          name: "Magic Initiate",
          source: "XPHB",
          edition: "one",
          json: JSON.stringify(MAGIC_INITIATE),
        },
        { name: "Cold Caster", source: "FRHoF", edition: "one", json: JSON.stringify(COLD_CASTER) },
      ],
      spells: [
        spell("Fireball", 3),
        spell("Shield", 1),
        spell("Light", 0),
        spell("Bless", 1),
        spell("Guidance", 0),
      ],
      spellClasses: [
        { spell_name: "Bless", spell_source: "PHB", class_name: "Cleric", class_source: "PHB" },
      ],
      spellGrants: [
        grant("Shield", 3),
        grant("Fireball", 13),
        grant("Light", 3, 1),
        { ...grant("Light", 0, 0, 0), ...initiate },
        { ...grant("Shield", 0, 0, 1), ...initiate },
        { ...grant("Guidance", 0, 1, 0), ...initiate },
        { ...grant("Light", 0, 0, 0), ...coldCaster },
        { ...grant("Shield", 0, 0, 1), ...coldCaster },
        { ...grant("Bless", 0, 0, 1), ...coldCaster },
        { ...grant("Guidance", 0, 1, 2), ...coldCaster },
      ],
    });
  });

  afterAll(() => rmSync(dataDir, { recursive: true, force: true }));

  beforeEach(() => {
    opened = openTestDatabases();
    routes = spellsRoutes(dataDir, opened.homebrewDb);
  });

  afterEach(() => {
    opened.charactersDb.$client.close();
    opened.homebrewDb.$client.close();
  });

  const eldritchKnight =
    "grantor=subclass&name=Eldritch%20Knight&source=PHB&parentName=Fighter&parentSource=PHB";

  it("lists what a grantor gives outright by a level, leaving out its picks and later grants", async () => {
    const res = await routes.request(`/spells/granted?${eldritchKnight}&level=3`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      spells: [{ name: "Shield", source: "PHB" }],
      blocks: [],
      picks: { cantrips: 0, spells: 0, learned: 0, alternatives: false },
    });

    const early = await routes.request(`/spells/granted?${eldritchKnight}&level=2`);
    expect(await early.json()).toEqual({
      spells: [],
      blocks: [],
      picks: { cantrips: 0, spells: 0, learned: 0, alternatives: false },
    });

    const later = await routes.request(`/spells/granted?${eldritchKnight}&level=13`);
    expect((await later.json()).spells).toEqual([
      { name: "Fireball", source: "PHB" },
      { name: "Shield", source: "PHB" },
    ]);
  });

  it("counts the picks a row offers, its alternative blocks read as one", async () => {
    const res = await routes.request(
      "/spells/granted?grantor=feat&name=Magic%20Initiate&source=XPHB&level=1",
    );
    expect(await res.json()).toEqual({
      spells: [],
      blocks: ["Cleric Spells", "Wizard Spells"],
      picks: { cantrips: 2, spells: 1, learned: 0, alternatives: true },
    });
  });

  it("labels an unnamed block by every spell it gives outright, or its position where it gives none", async () => {
    const cold = "grantor=feat&name=Cold%20Caster&source=FRHoF&level=1";
    const res = await routes.request(`/spells/granted?${cold}`);
    expect((await res.json()).blocks).toEqual(["Light", "Bless, Shield", "Option 3"]);
    const chosen = await routes.request(`/spells/granted?${cold}&block=1`);
    expect(await chosen.json()).toMatchObject({
      spells: [
        { name: "Bless", source: "PHB" },
        { name: "Shield", source: "PHB" },
      ],
      blocks: ["Light", "Bless, Shield", "Option 3"],
    });
  });

  it("narrows a chosen alternative block to its own outright spells and picks", async () => {
    const initiate = "grantor=feat&name=Magic%20Initiate&source=XPHB&level=1";
    const wizard = await routes.request(`/spells/granted?${initiate}&block=1`);
    expect(await wizard.json()).toEqual({
      spells: [{ name: "Shield", source: "PHB" }],
      blocks: ["Cleric Spells", "Wizard Spells"],
      picks: { cantrips: 2, spells: 1, learned: 0, alternatives: false },
    });
    const cleric = await routes.request(`/spells/granted?${initiate}&block=0`);
    expect((await cleric.json()).spells).toEqual([{ name: "Light", source: "PHB" }]);
  });

  it("reads a block index past the row's last block as unchosen, as the picks do", async () => {
    const initiate = "grantor=feat&name=Magic%20Initiate&source=XPHB&level=1";
    const past = await routes.request(`/spells/granted?${initiate}&block=5`);
    const unchosen = await routes.request(`/spells/granted?${initiate}`);
    expect(await past.json()).toEqual(await unchosen.json());

    const lookup = async (block: number) => {
      const res = await routes.request("/spells/lookup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          spells: [{ name: "Guidance", source: "PHB" }],
          offer: {
            grantor: "feat",
            ref: { name: "Magic Initiate", source: "XPHB" },
            level: 1,
            block,
          },
        }),
      });
      return (await res.json()).spells[0].listed;
    };
    expect(await lookup(1)).toBe(false);
    expect(await lookup(5)).toBe(true);
  });

  it("gives nothing for a grantor whose parent the request leaves off", async () => {
    const res = await routes.request(
      "/spells/granted?grantor=subclass&name=Eldritch%20Knight&source=PHB&level=20",
    );
    expect(await res.json()).toEqual({
      spells: [],
      blocks: [],
      picks: { cantrips: 0, spells: 0, learned: 0, alternatives: false },
    });
  });

  it("looks up each spell's name, level and standing on a list, in order", async () => {
    insertHomebrewSpell(opened.homebrewDb, "1", acidSplash());
    const lookup = (body: unknown) =>
      routes.request("/spells/lookup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
    const spells = [
      { name: "Bless", source: "PHB" },
      { name: "Light", source: "PHB" },
      { homebrewId: "1" },
      { name: "Wish", source: "PHB" },
    ];

    const listed = await lookup({
      spells,
      list: {
        class: { name: "Fighter", source: "PHB" },
        subclass: { name: "Eldritch Knight", source: "PHB" },
      },
    });
    expect(await listed.json()).toEqual({
      spells: [
        { name: "Bless", level: 1, listed: false },
        { name: "Light", level: 0, listed: true },
        { name: "Acid Splash", level: 0, listed: false },
        null,
      ],
    });

    const early = await lookup({
      spells: [{ name: "Light", source: "PHB" }],
      list: {
        class: { name: "Fighter", source: "PHB" },
        subclass: { name: "Eldritch Knight", source: "PHB" },
        level: 2,
      },
    });
    expect((await early.json()).spells).toEqual([{ name: "Light", level: 0, listed: false }]);

    const bare = await lookup({ spells });
    expect((await bare.json()).spells).toEqual([
      { name: "Bless", level: 1 },
      { name: "Light", level: 0 },
      { name: "Acid Splash", level: 0 },
      null,
    ]);
  });

  it("looks up each spell's standing on a row's offer by its level, a spell given outright off it", async () => {
    insertHomebrewSpell(opened.homebrewDb, "1", acidSplash());
    const lookup = async (level: number) => {
      const res = await routes.request("/spells/lookup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          spells: [
            { name: "Light", source: "PHB" },
            { name: "Shield", source: "PHB" },
            { homebrewId: "1" },
          ],
          offer: {
            grantor: "subclass",
            ref: { name: "Eldritch Knight", source: "PHB" },
            parent: { name: "Fighter", source: "PHB" },
            level,
          },
        }),
      });
      return (await res.json()).spells;
    };
    expect(await lookup(3)).toEqual([
      { name: "Light", level: 0, listed: true },
      { name: "Shield", level: 1, listed: false },
      { name: "Acid Splash", level: 0, listed: false },
    ]);
    expect((await lookup(2))[0]).toEqual({ name: "Light", level: 0, listed: false });
  });

  it("refuses a lookup naming both a list and an offer", async () => {
    const res = await routes.request("/spells/lookup", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        spells: [],
        list: { class: { name: "Wizard", source: "PHB" } },
        offer: { grantor: "feat", ref: { name: "Magic Initiate", source: "XPHB" }, level: 1 },
      }),
    });
    expect(res.status).toBe(400);
  });
});
