/** The catalog monsters a spell summons, such as the Bestial Spirit and its versions Summon Beast calls. */
import { summonsResponseSchema } from "@dnd/catalog";
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { listSummons } from "../db/queries/summons.ts";
import { catalogOutOfDate } from "./errors.ts";

const listQuery = z.object({
  spell: z.string().min(1).openapi({ example: "Summon Beast" }),
  source: z.string().min(1).openapi({ example: "TCE" }),
});

/** Unbounded: a spell summons one stat block and a handful of its versions. */
const list = createRoute({
  method: "get",
  path: "/summons",
  tags: ["catalog"],
  summary: "List the catalog monsters a spell summons",
  description:
    "Catalog monsters whose stat block names the spell as its summoner, its versions among " +
    "them, by name then source. The spell's source fixes the edition. Homebrew monsters are " +
    "not offered.",
  request: { query: listQuery },
  responses: {
    200: {
      description: "Each monster the spell summons",
      content: { "application/json": { schema: summonsResponseSchema } },
    },
    503: catalogOutOfDate,
  },
});

export function summonsRoutes(dataDir: string) {
  const routes = new OpenAPIHono();

  routes.openapi(list, (c) => {
    const { spell, source } = c.req.valid("query");
    return c.json(summonsResponseSchema.parse({ items: listSummons(dataDir, spell, source) }), 200);
  });

  return routes;
}
