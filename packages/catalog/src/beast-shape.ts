/** The beasts a Wild Shape can take, read from monster rows in the 5etools bestiary shape. */
import { challengeRatingValue } from "@dnd/rules";
import { z } from "zod";
import { isRecord } from "./entry-text.ts";

/** A beast a druid can take the shape of, with its challenge rating as printed, `"1/4"`, and its hit points. */
const beastShapeSchema = z.strictObject({
  name: z.string().min(1),
  source: z.string().min(1),
  cr: z.string().min(1),
  hp: z.int().min(1),
});

export type BeastShape = z.infer<typeof beastShapeSchema>;

export const beastShapesResponseSchema = z.strictObject({ items: z.array(beastShapeSchema) });

/** A whole number of hit points: the average, or a `special` that prints only a number. */
function plainHitPoints(hp: unknown): number | null {
  if (!isRecord(hp)) return null;
  const value =
    typeof hp.average === "number"
      ? hp.average
      : typeof hp.special === "string"
        ? Number(hp.special)
        : Number.NaN;
  return Number.isInteger(value) && value > 0 ? value : null;
}

/**
 * What a Wild Shape reads of a monster: its rating, as printed and as a number, its hit points,
 * and whether it swims or flies. Null where it is no beast a druid can become: another type, a
 * swarm, or a beast with no plain rating or no plain hit points.
 */
export function beastShapeFacts(json: unknown) {
  if (!isRecord(json)) return null;
  const type = isRecord(json.type) ? json.type : { type: json.type };
  if (type.type !== "beast" || type.swarmSize !== undefined) return null;
  const cr = isRecord(json.cr) ? json.cr.cr : json.cr;
  if (typeof cr !== "string" || Number.isNaN(challengeRatingValue(cr))) return null;
  const hp = plainHitPoints(json.hp);
  if (hp === null) return null;
  const speed = isRecord(json.speed) ? json.speed : {};
  return {
    cr,
    value: challengeRatingValue(cr),
    hp,
    swim: speed.swim !== undefined,
    fly: speed.fly !== undefined,
  };
}
