import { describe, expect, it } from "vitest";
import { characterFileSchema, defaultCharacterState, PRESET_PAGES } from "./index.ts";

const file = {
  format: "local-dnd-character-sheet/character",
  version: 4,
  definition: {
    name: "Mira",
    edition: "one",
    levels: [{ class: { name: "Wizard", source: "XPHB" } }],
    race: { name: "Human", source: "XPHB" },
    background: { name: "Sage", source: "XPHB" },
    abilityScores: { str: 8, dex: 14, con: 13, int: 15, wis: 12, cha: 10 },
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
  },
  state: defaultCharacterState(),
  pages: PRESET_PAGES,
};

const without = (...slugs: string[]) => PRESET_PAGES.filter((page) => !slugs.includes(page.slug));

/** A file exported before the Backstory, Combat and Companions presets, which lists every other one. */
const v1 = { ...file, version: 1, pages: without("backstory", "combat", "companions") };

/** A file exported before the Combat and Companions presets, which lists every other one. */
const v2 = { ...file, version: 2, pages: without("combat", "companions") };

/** A file exported before the Companions preset, which lists every other one. */
const v3 = { ...file, version: 3, pages: without("companions") };

describe("characterFileSchema", () => {
  it("reads back what it wrote", () => {
    const parsed = characterFileSchema.parse(file);
    expect(characterFileSchema.parse(JSON.parse(JSON.stringify(parsed)))).toEqual(parsed);
  });

  it("reads back a custom condition", () => {
    const marked = { ...file, state: { ...file.state, customConditions: ["Marked"] } };
    expect(characterFileSchema.parse(structuredClone(marked)).state.customConditions).toEqual([
      "Marked",
    ]);
  });

  it("refuses a version it does not know, naming the field", () => {
    const result = characterFileSchema.safeParse({ ...file, version: 5 });
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([["version"]]);
  });

  it("reads a file that leaves out a preset page the user deleted", () => {
    const pages = PRESET_PAGES.slice(1);
    expect(characterFileSchema.parse({ ...file, pages }).pages).toEqual(pages);
  });

  it("drops the stock Alignment page a version 1 file lists, and keeps an edited one as the user's", () => {
    const section = { kind: "section", section: "alignment" };
    const note = { kind: "text", text: "Oath of Ruin" };
    const stock = { slug: "alignment", title: "Alignment", hidden: true, blocks: [section] };
    const edited = { slug: "alignment", title: "Creed", hidden: false, blocks: [section, note] };

    expect(characterFileSchema.parse({ ...v1, pages: [...v1.pages, stock] }).pages).toEqual(
      PRESET_PAGES,
    );
    expect(characterFileSchema.parse({ ...v1, pages: [...v1.pages, edited] }).pages.at(-1)).toEqual(
      { ...edited, blocks: [{ kind: "unknown", raw: section }, note] },
    );
  });

  it("gives a version 1 file the stock Backstory page, just before Notes", () => {
    const parsed = characterFileSchema.parse(v1);
    expect(parsed.version).toBe(4);
    expect(parsed.pages).toEqual(PRESET_PAGES);
  });

  it("moves a page a version 1 file holds under backstory aside, keeping its blocks", () => {
    const own = { slug: "backstory", title: "My story", hidden: false, blocks: [] };
    const pages = characterFileSchema.parse({ ...v1, pages: [...v1.pages, own] }).pages;

    expect(pages.slice(0, -1)).toEqual(PRESET_PAGES);
    expect(pages.at(-1)).toEqual({
      ...own,
      slug: expect.stringMatching(/^backstory-[0-9a-f]{8}$/),
    });
  });

  it("gives a version 2 file the stock Combat page, just after Stats", () => {
    const parsed = characterFileSchema.parse(v2);
    expect(parsed.version).toBe(4);
    expect(parsed.pages).toEqual(PRESET_PAGES);
  });

  it("puts Combat first in a version 2 file that has no Stats page", () => {
    const pages = v2.pages.slice(1);
    expect(characterFileSchema.parse({ ...v2, pages }).pages).toEqual([
      PRESET_PAGES[1],
      PRESET_PAGES[2],
      ...pages,
    ]);
  });

  it("moves a page a version 2 file holds under combat aside, keeping its blocks", () => {
    const own = { slug: "combat", title: "Fight log", hidden: false, blocks: [] };
    const pages = characterFileSchema.parse({ ...v2, pages: [...v2.pages, own] }).pages;

    expect(pages.slice(0, -1)).toEqual(PRESET_PAGES);
    expect(pages.at(-1)).toEqual({ ...own, slug: expect.stringMatching(/^combat-[0-9a-f]{8}$/) });
  });

  it("gives a version 3 file the stock Companions page, just after Combat", () => {
    const parsed = characterFileSchema.parse(v3);
    expect(parsed.version).toBe(4);
    expect(parsed.pages).toEqual(PRESET_PAGES);
  });

  it("puts Companions just after Stats in a version 3 file that has no Combat page", () => {
    const pages = without("combat", "companions");
    expect(characterFileSchema.parse({ ...v3, pages }).pages).toEqual(without("combat"));
  });

  it("moves a page a version 3 file holds under companions aside, keeping its blocks", () => {
    const own = { slug: "companions", title: "Pets", hidden: false, blocks: [] };
    const pages = characterFileSchema.parse({ ...v3, pages: [...v3.pages, own] }).pages;

    expect(pages.slice(0, -1)).toEqual(PRESET_PAGES);
    expect(pages.at(-1)).toEqual({
      ...own,
      slug: expect.stringMatching(/^companions-[0-9a-f]{8}$/),
    });
  });

  it("keeps a version 4 file's Combat and Companions presets as written", () => {
    const pages = without("combat", "companions");
    expect(characterFileSchema.parse({ ...file, pages }).pages).toEqual(pages);
  });

  it("keeps a version 4 file's Backstory preset as written, edited or not", () => {
    const edited = PRESET_PAGES.map((page) =>
      page.slug === "backstory"
        ? { ...page, blocks: [{ kind: "text", text: "Raised by wolves" }] }
        : page,
    );
    expect(characterFileSchema.parse({ ...file, pages: edited }).pages).toEqual(edited);
  });

  it("refuses a page marked preset, which only an import decides", () => {
    const pages = PRESET_PAGES.map((page) => ({ ...page, preset: true }));
    expect(characterFileSchema.safeParse({ ...file, pages }).success).toBe(false);
  });
});
