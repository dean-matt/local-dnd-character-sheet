/** The humanoid races a favored enemy may name, read from the tags of the bestiary's humanoids. */
import { z } from "zod";

export const humanoidRacesResponseSchema = z.strictObject({ items: z.array(z.string().min(1)) });

/**
 * The tags upstream puts on a humanoid that name no race: a class or role, a template such as
 * a lycanthrope or a half-dragon, a stand-in for any race, and the few kinds a table does not
 * count as one. Matched lowercase. A tag upstream adds later lists as a race until named here.
 */
const NOT_RACES = new Set([
  "any race",
  "bard",
  "cleric",
  "dire corby",
  "druid",
  "half-black dragon",
  "half-dragon",
  "healer",
  "lava child",
  "lycanthrope",
  "mage",
  "monk",
  "paladin",
  "ranger",
  "shapechanger",
  "simic hybrid",
  "sorcerer",
  "warlock",
  "wizard",
]);

/** The races among humanoid `tags`, lowercase, each once, in order. */
export function humanoidRaces(tags: Iterable<string>): string[] {
  const races = new Set<string>();
  for (const tag of tags) {
    const race = tag.trim().toLowerCase();
    if (race && !NOT_RACES.has(race)) races.add(race);
  }
  return [...races].sort();
}
