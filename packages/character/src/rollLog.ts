/**
 * A roll the client already made, as the roll log records it and lists it. The pool is
 * `rollDice`'s own, discarded dice included, so a stored roll can explain its total.
 */
import { z } from "zod";

const rolledDieSchema = z.strictObject({
  faces: z.int().positive(),
  value: z.int(),
  kept: z.boolean(),
  sign: z.union([z.literal(1), z.literal(-1)]),
  /** What a die raised past its roll counts as; absent where it counts as `value`. */
  counts: z.int().optional(),
});

/**
 * What a roll was for. `dice` is a roll the rules text asks for without saying what it is;
 * `custom` is notation the player typed into the roll log.
 */
const rollTypeSchema = z.enum([
  "attack",
  "damage",
  "check",
  "save",
  "spell-attack",
  "spell-damage",
  "hit-die",
  "healing",
  "temporary-hp",
  "dice",
  "custom",
]);

export type RollType = z.infer<typeof rollTypeSchema>;

const rollTermSchema = z.strictObject({ source: z.string().min(1), value: z.int() });

export const rollRecordSchema = z.strictObject({
  type: rollTypeSchema,
  label: z.string().min(1),
  /** What the roll came from, such as a weapon, a spell or a skill; absent where nothing on the sheet made it. */
  origin: z.string().min(1).optional(),
  notation: z.string().min(1),
  total: z.int(),
  dice: z.array(rolledDieSchema),
  modifier: z.int(),
  /** What `modifier` is made of, such as an attack bonus and flanking; absent where the roll names none, as in a row stored before rolls did. */
  terms: z.array(rollTermSchema).optional(),
  critical: z.boolean(),
  mode: z.enum(["normal", "advantage", "disadvantage"]).optional(),
  reason: z.enum(["elven-accuracy", "lucky", "portent"]).optional(),
});

export type RollRecord = z.infer<typeof rollRecordSchema>;

/**
 * A `roll_log` row as an endpoint lists it, with the character that rolled it; each character
 * keeps its newest 200. A roll stored before rolls carried a type has none.
 */
export const rollLogEntrySchema = rollRecordSchema.extend({
  type: rollTypeSchema.optional(),
  id: z.int(),
  characterId: z.string(),
  characterName: z.string(),
  rolledAt: z.iso.datetime(),
});
