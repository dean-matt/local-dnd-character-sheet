/**
 * `POST /counterparts`: the rows a character names, sent together, and the row of the same
 * name each one becomes under the other edition. The answer is positional — the row for the
 * reference at index `i`, or `null` where that edition prints none.
 */
import { EDITIONS } from "@dnd/rules";
import { z } from "zod";

const COUNTERPART_TYPES = [
  "class",
  "subclass",
  "race",
  "subrace",
  "background",
  "feat",
  "optionalFeature",
  "spell",
  "item",
  "skill",
  "language",
] as const;

export type CounterpartType = (typeof COUNTERPART_TYPES)[number];

const rowRefSchema = z.strictObject({ name: z.string().min(1), source: z.string().min(1) });

/**
 * One row to find a counterpart for. `parent` is the class a subclass sits under or the race
 * a subrace does, by the name both editions share; the counterpart sits under that edition's
 * row of the name.
 */
const counterpartQuerySchema = rowRefSchema.extend({
  type: z.enum(COUNTERPART_TYPES),
  parent: z.string().min(1).optional(),
});

export type CounterpartQuery = z.infer<typeof counterpartQuerySchema>;

/** Past this a request is refused: a bound well past any character's picks. */
const MAX_COUNTERPARTS_PER_REQUEST = 2000;

export const counterpartRequestSchema = z.strictObject({
  edition: z.enum(EDITIONS),
  refs: z.array(counterpartQuerySchema).max(MAX_COUNTERPARTS_PER_REQUEST),
});

export const counterpartResponseSchema = z.strictObject({
  refs: z.array(rowRefSchema.nullable()),
});
