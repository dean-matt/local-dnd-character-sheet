/** The beasts Wild Shape and Ranger's Companion offer, read from monster rows in the 5etools bestiary shape. */
import { challengeRatingValue, SIZES, type Size } from "@dnd/rules";
import { z } from "zod";
import { isRecord } from "./entry-text.ts";

/** A beast a feature offers, with its challenge rating as printed, `"1/4"`, and its hit points. */
const beastShapeSchema = z.strictObject({
  name: z.string().min(1),
  source: z.string().min(1),
  cr: z.string().min(1),
  hp: z.int().min(1),
});

export type BeastShape = z.infer<typeof beastShapeSchema>;

export const beastShapesResponseSchema = z.strictObject({ items: z.array(beastShapeSchema) });

/**
 * A monster's hit points as a whole number: the average, or a `special` that prints only a
 * number. Null where it prints none, such as hit points that scale with a caster's level.
 */
export function monsterHitPoints(json: unknown): number | null {
  const hp = isRecord(json) ? json.hp : undefined;
  if (!isRecord(hp)) return null;
  const value =
    typeof hp.average === "number"
      ? hp.average
      : typeof hp.special === "string"
        ? Number(hp.special)
        : Number.NaN;
  return Number.isInteger(value) && value > 0 ? value : null;
}

/** Upstream's size letters, in the order of `SIZES`. */
const SIZE_LETTERS = ["T", "S", "M", "L", "H", "G"];

/** The largest of the sizes upstream lists, so a beast `Small or Medium` counts as Medium. */
function largestSize(size: unknown): Size | undefined {
  const index = Math.max(
    ...(Array.isArray(size) ? size : [size]).map((letter) => SIZE_LETTERS.indexOf(`${letter}`)),
  );
  return SIZES[index];
}

/**
 * What a feature that offers beasts reads of a monster, as Wild Shape does: its rating, as
 * printed and as a number, its hit points, its size, and whether it swims or flies. Null where it
 * is no beast to offer: another type, a swarm, or a beast with no plain rating, no plain hit
 * points or no size.
 */
export function beastShapeFacts(json: unknown) {
  if (!isRecord(json)) return null;
  const type = isRecord(json.type) ? json.type : { type: json.type };
  if (type.type !== "beast" || type.swarmSize !== undefined) return null;
  const cr = isRecord(json.cr) ? json.cr.cr : json.cr;
  if (typeof cr !== "string" || Number.isNaN(challengeRatingValue(cr))) return null;
  const hp = monsterHitPoints(json);
  const size = largestSize(json.size);
  if (hp === null || size === undefined) return null;
  const speed = isRecord(json.speed) ? json.speed : {};
  return {
    cr,
    value: challengeRatingValue(cr),
    hp,
    size,
    swim: speed.swim !== undefined,
    fly: speed.fly !== undefined,
  };
}
