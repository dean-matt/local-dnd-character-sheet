/** The humanoid races a favored enemy may name, from the catalog's humanoids. */
import { humanoidRaces, humanoidRacesResponseSchema } from "@dnd/catalog";
import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import { listHumanoidTags } from "../db/queries/humanoid-races.ts";
import { catalogOutOfDate } from "./errors.ts";

/** Unbounded: the bestiary's humanoids carry under a hundred distinct tags. */
const list = createRoute({
  method: "get",
  path: "/humanoid-races",
  tags: ["catalog"],
  summary: "List the humanoid races",
  description:
    "The tags of the catalog's humanoids that name a race, lowercase and sorted, from both " +
    "editions. A class or role, a template such as shapechanger or simic hybrid, any race, " +
    "and the few kinds a table does not count as a race, such as lava child, are left out. " +
    "Homebrew monsters are not read.",
  responses: {
    200: {
      description: "Each humanoid race",
      content: { "application/json": { schema: humanoidRacesResponseSchema } },
    },
    503: catalogOutOfDate,
  },
});

export function humanoidRacesRoutes(dataDir: string) {
  const routes = new OpenAPIHono();

  routes.openapi(list, (c) =>
    c.json(
      humanoidRacesResponseSchema.parse({ items: humanoidRaces(listHumanoidTags(dataDir)) }),
      200,
    ),
  );

  return routes;
}
