import { ABILITIES } from "@dnd/rules";
import { z } from "zod";
import { entriesSchema } from "./entry.ts";
import { itemChargesSchema } from "./item-charges.ts";
import { itemEffectSchema } from "./item-effect.ts";

const contentRef = z.strictObject({ name: z.string().min(1), source: z.string().min(1) });

/**
 * `source` is absent on a homebrew item, the same shape difference `SheetSpell` draws, and
 * `homebrewId` names the homebrew row it holds in its place.
 * `variant` is the magic variant an unresolved entry named, so the sheet can say what went
 * missing; a resolved one already carries the expanded name.
 */
const sheetItemFields = {
  name: z.string().min(1),
  /** The entry's `id`, absent until something needs to refer to it. */
  id: z.string().min(1).optional(),
  source: z.string().min(1).optional(),
  homebrewId: z.string().min(1).optional(),
  quantity: z.int().min(1),
  carried: z.boolean(),
  equipped: z.boolean(),
  attuned: z.boolean(),
};

/**
 * `abbreviation` is upstream's `type` code with its source suffix dropped — `M` for
 * `M|XPHB` — and `name` its label from the `itemType` lookups, null where none matches.
 */
const itemTypeSchema = z.strictObject({
  abbreviation: z.string().min(1),
  name: z.string().min(1).nullable(),
});

/** `bonus` is what the weapon adds to its own attack and damage rolls, such as a +1 weapon's. */
const weaponFactsSchema = z.strictObject({
  category: z.enum(["simple", "martial"]).nullable(),
  damage: z
    .strictObject({ dice: z.string().min(1), type: z.string().min(1).nullable() })
    .nullable(),
  bonus: z.strictObject({ attack: z.int(), damage: z.int() }),
});

/** `armorClass` is the printed AC with the item's own `bonusAc`; a shield's is what it adds. */
const armorFactsSchema = z.strictObject({
  category: z.enum(["light", "medium", "heavy", "shield"]),
  armorClass: z.int(),
});

const scoresSchema = z.partialRecord(z.enum(ABILITIES), z.int());

/**
 * The numbers the item changes while worn, attuned where it must be, besides armor's AC and a
 * weapon's own rolls: each distinct signed bonus it adds to AC, saves, spellcasting, checks or
 * proficiency, in ascending order; the scores it sets above what the wearer reaches without
 * them, and the ones it raises, the wearer's picks among them; the lowest d20 that scores a
 * critical hit; the class resource maximum it raises for a class the wearer has; and whether
 * it changes a speed.
 */
const itemGrantsSchema = z.strictObject({
  bonuses: z.array(z.int()),
  abilities: z.strictObject({ static: scoresSchema, bonus: scoresSchema }),
  critThreshold: z.int().min(2).max(19).nullable(),
  resource: z.strictObject({ name: z.string().min(1), amount: z.int().min(1) }).nullable(),
  speed: z.boolean(),
});

/** A price the item does not state, read from the rarity table `table` names. */
const valueEstimateSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("amount"),
    table: z.string().min(1),
    copper: z.number().min(0),
  }),
  z.strictObject({
    kind: z.literal("range"),
    table: z.string().min(1),
    min: z.number().min(0),
    max: z.number().min(0).nullable(),
  }),
  z.strictObject({ kind: z.literal("priceless"), table: z.string().min(1) }),
]);

/**
 * What the wearer picks on the item: `abilities` the scores it offers and how many to choose,
 * and whether it grants a proficiency or a language that upstream flags without naming.
 */
const itemOffersSchema = z.strictObject({
  abilities: z
    .strictObject({ from: z.array(z.enum(ABILITIES)).min(1), count: z.int().min(1) })
    .nullable(),
  proficiency: z.boolean(),
  language: z.boolean(),
});

const sheetItemSchema = z.discriminatedUnion("resolved", [
  z.strictObject({
    resolved: z.literal(true),
    ...sheetItemFields,
    type: itemTypeSchema.nullable(),
    rarity: z.string().min(1).nullable(),
    requiresAttunement: z.boolean(),
    /** Pounds for one, null for an item that states none. */
    weight: z.number().min(0).nullable(),
    /** Copper pieces for one, null for an item that states no price. */
    value: z.number().min(0).nullable(),
    /** Null where `value` is printed or no table prices the item, so a total never sums it. */
    estimate: valueEstimateSchema.nullable(),
    weapon: weaponFactsSchema.nullable(),
    armor: armorFactsSchema.nullable(),
    offers: itemOffersSchema,
    grants: itemGrantsSchema,
    /** Null for an item that prints no charge count. */
    charges: itemChargesSchema.nullable(),
    /** Absent for an item whose drinking the sheet applies nothing of. */
    effect: itemEffectSchema.optional(),
    entries: entriesSchema,
    /** The refusal a table overrode to hold this variant on this base item. */
    overridden: z.string().min(1).optional(),
  }),
  z.strictObject({
    resolved: z.literal(false),
    ...sheetItemFields,
    variant: contentRef.optional(),
  }),
]);

/**
 * A character's inventory in the order the definition lists it, each entry resolved
 * against its catalog or homebrew row and a magic variant expanded against its base item.
 * A reference nothing answers keeps its stored name, marked unresolved.
 *
 * A projection of a character rather than a catalog row, it lives here for the reason
 * `features.ts` gives.
 */
export const characterInventorySchema = z.strictObject({ items: z.array(sheetItemSchema) });

export type SheetItem = z.infer<typeof sheetItemSchema>;
export type CharacterInventory = z.infer<typeof characterInventorySchema>;
