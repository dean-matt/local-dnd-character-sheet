/**
 * A stored character's spells, resolved on read against the catalog and homebrew. Gear merged
 * into the form the play state holds attaches none.
 */
import { characterSpellsSchema } from "@dnd/catalog";
import { characterDefinitionSchema, characterStateSchema, withGearMerged } from "@dnd/character";
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { resolveCharacterSpells } from "../db/queries/character-spells.ts";
import type { CharactersDb } from "../db/queries/characters.ts";
import { getCharacter, getCharacterState } from "../db/queries/characters.ts";
import type { HomebrewDb } from "../db/queries/homebrew.ts";
import { catalogOutOfDate, notFound } from "./errors.ts";

const read = createRoute({
  method: "get",
  path: "/characters/{id}/spells",
  tags: ["characters"],
  summary: "List a character's spells, each resolved against its catalog or homebrew row",
  description:
    "In the order the definition lists them, then the spells its subclasses give by their " +
    "class levels and those its equipped items attach, each marked with its grantor. " +
    "An item merged into the form the play state holds attaches none. " +
    "A reference that resolves to nothing is " +
    "listed with `resolved: false`, never dropped and never a 4xx: a catalog reference keeps " +
    'its stored name and source, and a homebrew one, which stores neither, reads "Homebrew".',
  request: { params: z.object({ id: z.string() }) },
  responses: {
    200: {
      description: "The character's spells",
      content: { "application/json": { schema: characterSpellsSchema } },
    },
    404: notFound("character"),
    503: catalogOutOfDate,
  },
});

export function characterSpellsRoutes(
  charactersDb: CharactersDb,
  dataDir: string,
  homebrewDb: HomebrewDb,
) {
  const routes = new OpenAPIHono();

  routes.openapi(read, (c) => {
    const row = getCharacter(charactersDb, c.req.valid("param").id);
    if (!row) return c.json({ error: "No character with that id" }, 404);
    const stored = characterDefinitionSchema.parse(row.definition);
    const state = characterStateSchema.parse(getCharacterState(charactersDb, row.id)?.state);
    const definition = { ...stored, inventory: withGearMerged(stored.inventory, state) };
    return c.json(
      characterSpellsSchema.parse(resolveCharacterSpells(dataDir, homebrewDb, definition)),
      200,
    );
  });

  return routes;
}
