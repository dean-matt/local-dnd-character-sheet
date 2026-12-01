/** The catalog's beasts a feature offers, such as Wild Shape, within the limits the caller names. */
import { beastShapeFacts, beastShapesResponseSchema } from "@dnd/catalog";
import { beastShapeAllowed, EDITIONS, SIZES } from "@dnd/rules";
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { listBeasts } from "../db/queries/beasts.ts";
import { catalogOutOfDate } from "./errors.ts";

const flag = (description: string) =>
  z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .openapi({ description });

const listQuery = z.object({
  edition: z.enum(EDITIONS),
  maxCr: z.coerce
    .number()
    .min(0)
    .openapi({ description: "The highest challenge rating to read", example: 0.25 }),
  swim: flag("false leaves out a beast with a swimming speed"),
  fly: flag("false leaves out a beast with a flying speed"),
  maxSize: z.enum(SIZES).optional().openapi({
    description: "The largest size to read; a beast of several sizes counts as its largest",
    example: "medium",
  }),
  exclude: z.string().optional().openapi({
    description: "Comma-separated source abbreviations whose beasts to leave out",
    example: "VGM,SCAG",
  }),
});

/** Unbounded, unlike a row list: one edition holds a few hundred beasts, which the rating narrows further. */
const list = createRoute({
  method: "get",
  path: "/beasts",
  tags: ["catalog"],
  summary: "List the beasts within a challenge rating, speed and size limits",
  description:
    "Catalog beasts of one edition, by name then source, leaving out swarms and any beast " +
    "with no plain challenge rating. Homebrew monsters are not offered.",
  request: { query: listQuery },
  responses: {
    200: {
      description: "Each beast within the limits",
      content: { "application/json": { schema: beastShapesResponseSchema } },
    },
    503: catalogOutOfDate,
  },
});

export function beastsRoutes(dataDir: string) {
  const routes = new OpenAPIHono();

  routes.openapi(list, (c) => {
    const { edition, maxCr, swim, fly, maxSize, exclude } = c.req.valid("query");
    const excluded = new Set(exclude?.split(","));
    const items = listBeasts(dataDir, edition).flatMap(({ name, source, json }) => {
      const facts = beastShapeFacts(JSON.parse(json));
      return facts &&
        !excluded.has(source) &&
        beastShapeAllowed({ maxCr, swim, fly, maxSize }, { ...facts, cr: facts.value })
        ? [{ name, source, cr: facts.cr, hp: facts.hp }]
        : [];
    });
    return c.json(beastShapesResponseSchema.parse({ items }), 200);
  });

  return routes;
}
