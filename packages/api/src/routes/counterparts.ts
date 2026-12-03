/**
 * The row each of a character's picks becomes under the other edition, in one request. A
 * `POST` because the batch is a body a query string would have to encode; it reads and
 * writes nothing.
 */
import { counterpartRequestSchema, counterpartResponseSchema } from "@dnd/catalog";
import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import { findCounterparts } from "../db/queries/counterparts.ts";
import { catalogOutOfDate } from "./errors.ts";

const find = createRoute({
  method: "post",
  path: "/counterparts",
  tags: ["catalog"],
  summary: "Find the row of the same name each reference has under another edition, in order",
  request: {
    body: {
      required: true,
      content: { "application/json": { schema: counterpartRequestSchema } },
    },
  },
  responses: {
    200: {
      description: "The counterpart of each reference, or null where that edition prints none",
      content: { "application/json": { schema: counterpartResponseSchema } },
    },
    503: catalogOutOfDate,
  },
});

export function counterpartsRoutes(dataDir: string) {
  const routes = new OpenAPIHono();

  routes.openapi(find, (c) => {
    const { edition, refs } = c.req.valid("json");
    const found = findCounterparts(dataDir, edition, refs);
    return c.json(
      { refs: found.map((row) => (row ? { name: row.name, source: row.source } : null)) },
      200,
    );
  });

  return routes;
}
