import { randomUUID } from "node:crypto";
import {
  HOMEBREW_SOURCE,
  homebrewClassDetailSchema,
  homebrewClassFeaturesSchema,
  homebrewClassInputSchema,
  homebrewClassRecordSchema,
  homebrewClassResourcesSchema,
} from "@dnd/catalog";
import type { PickNamer } from "@dnd/character";
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { homebrewClasses } from "../db/homebrew.ts";
import { type CharactersDb, charactersReferencingHomebrew } from "../db/queries/characters.ts";
import {
  deleteHomebrewClass,
  getHomebrewClass,
  type HomebrewDb,
  insertHomebrewClass,
  listHomebrewClasses,
  listHomebrewClassFeatures,
  listHomebrewClassResources,
  listHomebrewSubclassFeatures,
  replaceHomebrewClassFeatures,
  replaceHomebrewClassResources,
  subclassesOfHomebrewClass,
  updateHomebrewClass,
} from "../db/queries/homebrew.ts";
import { notFound } from "./errors.ts";
import {
  claimName,
  holder,
  idParam,
  nameTaken,
  nameTakenError,
  orphanedPicks,
  picksHeld,
  referenced,
  referencedError,
  toClassRecord,
} from "./homebrew.ts";
import { homebrewClassFeaturesInputSchema } from "./homebrew-mechanics.ts";

const CLASS_NOT_FOUND = "No homebrew class with that id";

const names = new Intl.ListFormat("en", { type: "conjunction" });

const dieHeld = (
  { name, hitDie }: { name: string; hitDie: number },
  characters: { id: string; name: string }[],
) => ({
  error: `${name} is held by ${names.format(characters.map((held) => held.name))}, so its hit die stays d${hitDie}. Keep d${hitDie}, or add a class with another name for the new die.`,
  characters,
});

const subclassesHeld = (
  { name }: { name: string },
  subclasses: { id: string; name: string }[],
) => ({
  error: `${name} has the subclasses ${names.format(subclasses.map((held) => held.name))}, so it cannot be deleted. Delete them first.`,
  subclasses,
});

const listClasses = createRoute({
  method: "get",
  path: "/homebrew/classes",
  tags: ["homebrew"],
  summary: "List every homebrew class",
  responses: {
    200: {
      description: "Every homebrew class",
      content: { "application/json": { schema: z.array(homebrewClassRecordSchema) } },
    },
  },
});

const readClass = createRoute({
  method: "get",
  path: "/homebrew/classes/{id}",
  tags: ["homebrew"],
  summary: "Read one homebrew class",
  request: { params: idParam },
  responses: {
    200: {
      description: "The homebrew class and its resource tables",
      content: { "application/json": { schema: homebrewClassDetailSchema } },
    },
    404: notFound("homebrew class"),
  },
});

const createClass = createRoute({
  method: "post",
  path: "/homebrew/classes",
  tags: ["homebrew"],
  summary: "Create a homebrew class",
  request: {
    body: { content: { "application/json": { schema: homebrewClassInputSchema } } },
  },
  responses: {
    201: {
      description: "The created homebrew class",
      content: { "application/json": { schema: homebrewClassRecordSchema } },
    },
    409: nameTaken("homebrew class"),
  },
});

const updateClass = createRoute({
  method: "put",
  path: "/homebrew/classes/{id}",
  tags: ["homebrew"],
  summary: "Replace a homebrew class",
  request: {
    params: idParam,
    body: { content: { "application/json": { schema: homebrewClassInputSchema } } },
  },
  responses: {
    200: {
      description: "The updated homebrew class",
      content: { "application/json": { schema: homebrewClassRecordSchema } },
    },
    404: notFound("homebrew class"),
    409: {
      description:
        "Another class of that edition has this name, or a character holds the class and the hit die would change, or picked spells for a feature of it or its subclasses and the name would change",
      content: {
        "application/json": {
          schema: z.union([
            nameTaken("homebrew class").content["application/json"].schema,
            referenced("homebrew class").content["application/json"].schema,
          ]),
        },
      },
    },
  },
});

const removeClass = createRoute({
  method: "delete",
  path: "/homebrew/classes/{id}",
  tags: ["homebrew"],
  summary: "Delete a homebrew class",
  request: { params: idParam },
  responses: {
    204: { description: "The homebrew class was deleted" },
    404: notFound("homebrew class"),
    409: {
      description: "A character references the class, or it still has subclasses",
      content: {
        "application/json": {
          schema: z.union([
            referenced("homebrew class").content["application/json"].schema,
            z.object({
              error: z.string(),
              subclasses: z.array(z.object({ id: z.string(), name: z.string() })),
            }),
          ]),
        },
      },
    },
  },
});

const readFeatures = createRoute({
  method: "get",
  path: "/homebrew/classes/{id}/features",
  tags: ["homebrew"],
  summary: "List a homebrew class's features",
  request: { params: idParam },
  responses: {
    200: {
      description: "The class's features, by level then name",
      content: { "application/json": { schema: homebrewClassFeaturesSchema } },
    },
    404: notFound("homebrew class"),
  },
});

const replaceFeatures = createRoute({
  method: "put",
  path: "/homebrew/classes/{id}/features",
  tags: ["homebrew"],
  summary: "Replace a homebrew class's features",
  request: {
    params: idParam,
    body: { content: { "application/json": { schema: homebrewClassFeaturesInputSchema } } },
  },
  responses: {
    200: {
      description: "The class's features as stored",
      content: { "application/json": { schema: homebrewClassFeaturesSchema } },
    },
    404: notFound("homebrew class"),
    409: picksHeld("homebrew class"),
  },
});

const readResources = createRoute({
  method: "get",
  path: "/homebrew/classes/{id}/resources",
  tags: ["homebrew"],
  summary: "List a homebrew class's resource tables",
  request: { params: idParam },
  responses: {
    200: {
      description: "The class's resource tables, by name",
      content: { "application/json": { schema: homebrewClassResourcesSchema } },
    },
    404: notFound("homebrew class"),
  },
});

const replaceResources = createRoute({
  method: "put",
  path: "/homebrew/classes/{id}/resources",
  tags: ["homebrew"],
  summary: "Replace a homebrew class's resource tables",
  request: {
    params: idParam,
    body: { content: { "application/json": { schema: homebrewClassResourcesSchema } } },
  },
  responses: {
    200: {
      description: "The class's resource tables as stored",
      content: { "application/json": { schema: homebrewClassResourcesSchema } },
    },
    404: notFound("homebrew class"),
  },
});

export function homebrewClassesRoutes(db: HomebrewDb, charactersDb: CharactersDb) {
  const routes = new OpenAPIHono();

  /**
   * The class named `name` with `features`, and each of its subclasses, whose features a pick
   * names by the class's name too.
   */
  const pickNamers = (
    id: string,
    name: string,
    features: readonly { name: string; level: number }[] = listHomebrewClassFeatures(db, id),
  ): PickNamer[] => [
    { kind: "class", name, features },
    ...subclassesOfHomebrewClass(db, id).map((subclass) => ({
      kind: "subclass" as const,
      name: subclass.name,
      class: { name, source: HOMEBREW_SOURCE },
      features: listHomebrewSubclassFeatures(db, subclass.id),
    })),
  ];

  routes.openapi(listClasses, (c) => c.json(listHomebrewClasses(db).map(toClassRecord)));

  routes.openapi(readClass, (c) => {
    const row = getHomebrewClass(db, c.req.valid("param").id);
    if (!row) return c.json({ error: CLASS_NOT_FOUND }, 404);
    return c.json(
      { ...toClassRecord(row), resources: listHomebrewClassResources(db, row.id) },
      200,
    );
  });

  routes.openapi(readResources, (c) => {
    const { id } = c.req.valid("param");
    if (!getHomebrewClass(db, id)) return c.json({ error: CLASS_NOT_FOUND }, 404);
    return c.json(listHomebrewClassResources(db, id), 200);
  });

  routes.openapi(replaceResources, (c) => {
    const { id } = c.req.valid("param");
    if (!getHomebrewClass(db, id)) return c.json({ error: CLASS_NOT_FOUND }, 404);
    replaceHomebrewClassResources(db, id, c.req.valid("json"));
    return c.json(listHomebrewClassResources(db, id), 200);
  });

  routes.openapi(readFeatures, (c) => {
    const { id } = c.req.valid("param");
    if (!getHomebrewClass(db, id)) return c.json({ error: CLASS_NOT_FOUND }, 404);
    return c.json(listHomebrewClassFeatures(db, id), 200);
  });

  routes.openapi(replaceFeatures, (c) => {
    const { id } = c.req.valid("param");
    const current = getHomebrewClass(db, id);
    if (!current) return c.json({ error: CLASS_NOT_FOUND }, 404);
    const features = c.req.valid("json");
    const orphaned = orphanedPicks(
      charactersDb,
      id,
      pickNamers(id, current.name),
      pickNamers(id, current.name, features),
    );
    if (orphaned) return c.json(orphaned, 409);
    replaceHomebrewClassFeatures(db, id, features);
    return c.json(listHomebrewClassFeatures(db, id), 200);
  });

  routes.openapi(createClass, (c) => {
    const input = c.req.valid("json");
    const result = claimName(
      () => insertHomebrewClass(db, randomUUID(), input),
      holder(db, homebrewClasses, input),
    );
    if ("taken" in result) return c.json(nameTakenError("homebrew class", result.taken), 409);
    return c.json(toClassRecord(result.row), 201);
  });

  routes.openapi(updateClass, (c) => {
    const { id } = c.req.valid("param");
    const input = c.req.valid("json");
    const current = getHomebrewClass(db, id);
    // Holders derive hit points from the stored die, so a new die would change them silently.
    // The check and the write share no transaction across the two files: a character created
    // on the class between them keeps the new die. An index table of holders is the way out.
    if (current && current.hitDie !== input.hd.faces) {
      const characters = charactersReferencingHomebrew(charactersDb, id);
      if (characters.length > 0) return c.json(dieHeld(current, characters), 409);
    }
    const orphaned =
      current &&
      orphanedPicks(charactersDb, id, pickNamers(id, current.name), pickNamers(id, input.name));
    if (orphaned) return c.json(orphaned, 409);
    const result = claimName(
      () => updateHomebrewClass(db, id, input),
      holder(db, homebrewClasses, input),
    );
    if ("taken" in result) return c.json(nameTakenError("homebrew class", result.taken), 409);
    if (!result.row) return c.json({ error: CLASS_NOT_FOUND }, 404);
    return c.json(toClassRecord(result.row), 200);
  });

  routes.openapi(removeClass, (c) => {
    const { id } = c.req.valid("param");
    const characters = charactersReferencingHomebrew(charactersDb, id);
    if (characters.length > 0) return c.json(referencedError("This class", characters), 409);
    const current = getHomebrewClass(db, id);
    const subclasses = current ? subclassesOfHomebrewClass(db, id) : [];
    if (current && subclasses.length > 0) return c.json(subclassesHeld(current, subclasses), 409);
    if (!deleteHomebrewClass(db, id)) return c.json({ error: CLASS_NOT_FOUND }, 404);
    return c.body(null, 204);
  });

  return routes;
}
