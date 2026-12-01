/** The beasts a Wild Shape can take, read from monster rows in the 5etools bestiary shape. */
import { challengeRatingValue } from "@dnd/rules";
import { z } from "zod";
import { isRecord } from "./entry-text.ts";

/** A beast a druid can take the shape of, with its challenge rating as printed, `"1/4"`. */
const beastShapeSchema = z.strictObject({
  name: z.string().min(1),
  source: z.string().min(1),
  cr: z.string().min(1),
});

export type BeastShape = z.infer<typeof beastShapeSchema>;

export const beastShapesResponseSchema = z.strictObject({ items: z.array(beastShapeSchema) });

/**
 * What a Wild Shape reads of a monster: its rating, as printed and as a number, and whether it
 * swims or flies, in any form. Null where it is no beast a druid can become: another type, a
 * swarm, or a beast with no plain rating.
 */
export function beastShapeFacts(json: unknown) {
  if (!isRecord(json)) return null;
  const type = isRecord(json.type) ? json.type : { type: json.type };
  if (type.type !== "beast" || type.swarmSize !== undefined) return null;
  const cr = isRecord(json.cr) ? json.cr.cr : json.cr;
  if (typeof cr !== "string" || Number.isNaN(challengeRatingValue(cr))) return null;
  const speed = isRecord(json.speed) ? json.speed : {};
  const alternate = isRecord(speed.alternate) ? speed.alternate : {};
  const moves = (mode: string) => speed[mode] !== undefined || alternate[mode] !== undefined;
  return { cr, value: challengeRatingValue(cr), swim: moves("swim"), fly: moves("fly") };
}
