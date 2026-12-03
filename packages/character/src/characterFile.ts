import { z } from "zod";
import { characterDefinitionSchema } from "./definition.ts";
import { characterPagesSchema, PRESET_PAGES } from "./pages.ts";
import { characterStateSchema } from "./state.ts";

const isSlug = (slug: string) => (page: unknown) =>
  typeof page === "object" && page !== null && "slug" in page && page.slug === slug;

const isAlignmentSection = (block: unknown) =>
  typeof block === "object" &&
  block !== null &&
  "kind" in block &&
  block.kind === "section" &&
  "section" in block &&
  block.section === "alignment";

/**
 * A file exported while Alignment had a preset page of its own still lists that page. The
 * stock page goes, as the migration that removed it drops it; an edited one stays as a page
 * of the user's, its alignment section degraded to `unknown` the way a database read
 * degrades it.
 */
function withoutAlignmentPage(pages: unknown): unknown {
  if (!Array.isArray(pages)) return pages;
  return pages.flatMap((page) => {
    if (typeof page !== "object" || page === null || !Array.isArray(page.blocks)) return [page];
    const { blocks } = page as { blocks: unknown[] };
    const stock =
      page.slug === "alignment" &&
      page.title === "Alignment" &&
      blocks.length === 1 &&
      isAlignmentSection(blocks[0]);
    if (stock) return [];
    return [
      {
        ...page,
        blocks: blocks.map((block) =>
          isAlignmentSection(block) ? { kind: "unknown", raw: block } : block,
        ),
      },
    ];
  });
}

/**
 * A version 1 file predates the Backstory preset, so a page it holds under `backstory` is
 * the user's own. That page moves to the slug plus a random suffix, as the migration that
 * added the preset moves one, rather than becoming a preset that restoring the defaults
 * would overwrite. The stock page goes just before Notes, where the migration puts it.
 */
function withBackstoryPage(pages: unknown): unknown {
  if (!Array.isArray(pages)) return pages;
  const renamed = pages.map((page) =>
    isSlug("backstory")(page)
      ? { ...page, slug: `backstory-${crypto.randomUUID().slice(0, 8)}` }
      : page,
  );
  const stock = PRESET_PAGES.find((page) => page.slug === "backstory");
  const notes = renamed.findIndex(isSlug("notes"));
  const at = notes === -1 ? renamed.length : notes;
  return [...renamed.slice(0, at), stock, ...renamed.slice(at)];
}

/** Reads a version 1 file as the version 2 it would be, written today. */
function fromVersionOne(file: unknown): unknown {
  if (typeof file !== "object" || file === null || !("version" in file) || file.version !== 1) {
    return file;
  }
  const { pages } = file as { pages?: unknown };
  return { ...file, version: 2, pages: withBackstoryPage(withoutAlignmentPage(pages)) };
}

/**
 * `pages` with the stock `slug` preset placed just after the first page of `after` it holds, or
 * first where it holds none. A page under `slug` predates that preset, so it is the user's own and
 * moves to the slug plus a random suffix, as the migration that added the preset moves one.
 */
function withPresetAfter(pages: unknown[], slug: string, after: readonly string[]): unknown[] {
  const renamed = pages.map((page) =>
    isSlug(slug)(page)
      ? { ...(page as object), slug: `${slug}-${crypto.randomUUID().slice(0, 8)}` }
      : page,
  );
  const stock = PRESET_PAGES.find((page) => page.slug === slug);
  const anchor = after.map((each) => renamed.findIndex(isSlug(each))).find((at) => at !== -1);
  const at = (anchor ?? -1) + 1;
  return [...renamed.slice(0, at), stock, ...renamed.slice(at)];
}

/** Reads a file at `version` as the next version, with the preset that version added. */
const addingPreset =
  (version: number, slug: string, after: readonly string[]) =>
  (file: unknown): unknown => {
    if (typeof file !== "object" || file === null || !("version" in file)) return file;
    if (file.version !== version) return file;
    const { pages } = file as { pages?: unknown };
    return {
      ...file,
      version: version + 1,
      ...(Array.isArray(pages) && { pages: withPresetAfter(pages, slug, after) }),
    };
  };

/** A version 2 file predates the Combat preset, which goes just after Stats. */
const fromVersionTwo = addingPreset(2, "combat", ["stats"]);

/** A version 3 file predates the Companions preset, which goes just after Combat, or Stats. */
const fromVersionThree = addingPreset(3, "companions", ["combat", "stats"]);

const fileSchema = <Definition extends z.ZodType>(definition: Definition) =>
  z.preprocess(
    (file) => fromVersionThree(fromVersionTwo(fromVersionOne(file))),
    z.strictObject({
      format: z.literal("local-dnd-character-sheet/character"),
      version: z.literal(4),
      definition,
      state: characterStateSchema,
      pages: characterPagesSchema,
    }),
  );

/**
 * A character as one file: what an export writes and an import reads. Catalog and
 * homebrew references stay as the definition holds them, so a file names rows rather
 * than carrying them, and imports whether or not they resolve here. A file names its
 * `version`, so a later shape can tell an older file apart rather than misread it.
 * `preset` is left out, since an import marks a page preset by its slug.
 */
export const characterFileSchema = fileSchema(characterDefinitionSchema);

/** A file exported while a character kept `customSkills`, which only an import still reads. */
export const legacyCharacterFileSchema = fileSchema(
  z.record(z.string(), z.unknown()).refine((definition) => Array.isArray(definition.customSkills)),
);

export type CharacterFile = z.infer<typeof characterFileSchema>;
export type LegacyCharacterFile = z.infer<typeof legacyCharacterFileSchema>;
