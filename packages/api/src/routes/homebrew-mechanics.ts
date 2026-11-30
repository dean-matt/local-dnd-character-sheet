/**
 * The input schemas of a homebrew class feature list, race and subrace, each holding the
 * `mechanics` it records to the list the sheet applies. `@dnd/catalog` leaves that list loose,
 * since it cannot read `@dnd/character`'s.
 */
import {
  homebrewClassFeaturesInputSchema as catalogFeaturesInputSchema,
  homebrewRaceInputSchema as catalogRaceInputSchema,
  homebrewSubraceInputSchema as catalogSubraceInputSchema,
  type Entries,
} from "@dnd/catalog";
import { mechanicListSchema } from "@dnd/character";
import type { z } from "@hono/zod-openapi";

type Path = (string | number)[];
type Context = z.core.$RefinementCtx;

function refuseUnreadable(mechanics: unknown, path: Path, context: Context) {
  const read = mechanicListSchema.safeParse(mechanics);
  for (const issue of read.error?.issues ?? []) {
    context.addIssue({ code: "custom", path: [...path, ...issue.path], message: issue.message });
  }
}

/** Features, each of whose recorded mechanics the sheet can read. */
export const homebrewClassFeaturesInputSchema = catalogFeaturesInputSchema.superRefine(
  (features, context) => {
    features.forEach(({ mechanics }, index) => {
      if (mechanics) refuseUnreadable(mechanics, [index, "mechanics"], context);
    });
  },
);

/**
 * A trait is a named node of `entries`; one that holds `mechanics` records what the sheet
 * applies. A trait the sheet cannot name, or two of one name, would apply to the wrong feature.
 */
function refuseUnreadableTraits({ entries }: { entries?: Entries }, context: Context) {
  const named = new Set<string>();
  (entries ?? []).forEach((node, index) => {
    if (typeof node === "string" || !("mechanics" in node)) return;
    const path = ["entries", index, "mechanics"];
    const name = typeof node.name === "string" ? node.name : "";
    if (!name || named.has(name.toLowerCase())) {
      const message = name
        ? `Two traits that record mechanics share the name "${name}"`
        : "A trait that records mechanics needs a name";
      context.addIssue({ code: "custom", path, message });
    }
    named.add(name.toLowerCase());
    refuseUnreadable(node.mechanics, path, context);
  });
}

/** A race whose traits' recorded mechanics the sheet can read. */
export const homebrewRaceInputSchema = catalogRaceInputSchema.superRefine(refuseUnreadableTraits);

/** A subrace whose traits' recorded mechanics the sheet can read. */
export const homebrewSubraceInputSchema =
  catalogSubraceInputSchema.superRefine(refuseUnreadableTraits);
