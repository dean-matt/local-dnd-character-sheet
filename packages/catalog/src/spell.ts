/**
 * A spell entry's `json`, in the shape `vendor/5etools/data/spells/spells-*.json` writes
 * it. Models the fields `packages/content/src/load/spells.ts` reads off an entry to
 * derive `concentration` and `ritual`; everything else upstream carries — range,
 * components, damage type, and the rest — passes through unparsed. A `content.db` spell
 * row and a homebrew one both carry this shape in their `json` column, so one schema
 * validates either.
 *
 * Passthrough rather than strict: see `item.ts` for why homebrew JSON does not carry the
 * same "an open object loses an edit" risk a character definition does.
 */
import { ABILITIES, EDITIONS } from "@dnd/rules";
import { z } from "zod";
import { entriesSchema } from "./entry.ts";

const durationSpanSchema = z.looseObject({
  concentration: z.boolean().optional(),
});

const metaSchema = z.looseObject({
  ritual: z.boolean().optional(),
});

export const spellEntrySchema = z.looseObject({
  name: z.string().min(1),
  source: z.string().min(1),
  level: z.int().min(0).max(9),
  school: z.string().min(1),
  duration: z.array(durationSpanSchema).min(1),
  meta: metaSchema.optional(),
  entries: entriesSchema.optional(),
});

export type SpellEntry = z.infer<typeof spellEntrySchema>;

/**
 * What a caller submits to create or rename a homebrew spell. `source` is never here —
 * the server always stamps `HOMEBREW_SOURCE` — and `edition` rides beside the entry
 * rather than inside it, since it is a `homebrew_spells` column, not a field the 5etools
 * shape carries.
 */
export const homebrewSpellInputSchema = spellEntrySchema.omit({ source: true }).extend({
  edition: z.enum(EDITIONS),
});

export type HomebrewSpellInput = z.infer<typeof homebrewSpellInputSchema>;

/** A stored homebrew spell, as an endpoint returns it. */
export const homebrewSpellRecordSchema = z.strictObject({
  id: z.string(),
  name: z.string(),
  edition: z.enum(EDITIONS),
  level: z.int().min(0).max(9),
  school: z.string(),
  concentration: z.boolean(),
  ritual: z.boolean(),
  json: spellEntrySchema,
  createdAt: z.iso.datetime(),
});

export type HomebrewSpellRecord = z.infer<typeof homebrewSpellRecordSchema>;

/** A spell row from `content.db`'s `spells` table, addressed by `(name, source)`. */
export const spellRecordSchema = z.strictObject({
  name: z.string().min(1),
  source: z.string().min(1),
  edition: z.enum(EDITIONS),
  level: z.int().min(0).max(9),
  school: z.string().min(1),
  concentration: z.boolean(),
  ritual: z.boolean(),
  json: spellEntrySchema,
});

export type SpellRecord = z.infer<typeof spellRecordSchema>;

/** `condition` is a reaction's trigger, and may carry `{@tag}` markup. */
const spellTimeSchema = z.looseObject({
  number: z.number(),
  unit: z.string().min(1),
  condition: z.string().min(1).optional(),
});

const spellRangeSchema = z.looseObject({
  type: z.string().min(1),
  distance: z.looseObject({ type: z.string().min(1), amount: z.number().optional() }).optional(),
});

const spellComponentsSchema = z.looseObject({
  v: z.boolean().optional(),
  s: z.boolean().optional(),
  r: z.boolean().optional(),
  m: z
    .union([
      z.string(),
      z.boolean(),
      z.looseObject({
        text: z.string(),
        cost: z.number().optional(),
        consume: z.union([z.boolean(), z.literal("optional")]).optional(),
      }),
    ])
    .optional(),
});

const spellDurationSchema = z.looseObject({
  type: z.string().min(1),
  duration: z
    .looseObject({
      type: z.string().min(1),
      amount: z.number().optional(),
      upTo: z.boolean().optional(),
    })
    .optional(),
  concentration: z.boolean().optional(),
  ends: z.array(z.string()).optional(),
});

/**
 * The four facts a caster checks before casting, in upstream's own shapes. Each is
 * optional, since a homebrew spell need not state it, and a value that does not match
 * is dropped rather than failing the whole list.
 */
export const spellCastingFactsSchema = z.strictObject({
  time: z.array(spellTimeSchema).min(1).optional(),
  range: spellRangeSchema.optional(),
  components: spellComponentsSchema.optional(),
  duration: z.array(spellDurationSchema).min(1).optional(),
});

/**
 * The damage types and the upcast text the sheet reads off a spell entry, beside its casting
 * facts. Each is optional, and a value that does not match is dropped.
 */
export const spellEffectSchema = z.looseObject({
  damageInflict: z.array(z.string().min(1)).min(1).optional(),
  spellAttack: z.array(z.string().min(1)).min(1).optional(),
  savingThrow: z.array(z.string().min(1)).min(1).optional(),
  scalingLevelDice: z.looseObject({ scaling: z.record(z.string(), z.string().min(1)) }).optional(),
  entriesHigherLevel: entriesSchema.optional(),
});

/** A spell entry's casting facts, each parsed alone, so one malformed field leaves the others standing. */
export function spellCastingFacts(json: Record<string, unknown>) {
  const { shape } = spellCastingFactsSchema;
  return {
    time: shape.time.safeParse(json.time).data,
    range: shape.range.safeParse(json.range).data,
    components: shape.components.safeParse(json.components).data,
    duration: shape.duration.safeParse(json.duration).data,
  };
}

const contentRef = z.strictObject({ name: z.string().min(1), source: z.string().min(1) });

/**
 * `source` is absent on a homebrew spell, which carries `homebrewId` in its place — the
 * same shape difference that tells a homebrew row from a catalog one everywhere else.
 * `origin` is the class the character learned it through, and `granted` marks a spell a
 * class, race, background or feat gives rather than one the player picked. `pickedFor`
 * names the race, subrace, background, feat, optional feature or class feature a pick was made
 * for, with a class feature's `level`; its `kind` stays a string because `@dnd/character` owns
 * that vocabulary. `fromItem` names the equipped item that lets the character cast a spell the
 * player did not pick, `itemCasts` each way an item casts it, and
 * `fromGrantor` the subclass, race, subrace, background, feat or optional feature that grants
 * one the definition does not list. `cost` is what casting a
 * granted spell spends, such as 2 Ki. `uses` is the count of casts that a
 * grantor limits the spell to, keyed in the state's `featureUses`; a `short` use returns on any
 * rest. Each cast is made without a slot, or with the pact slot where `slot` says so.
 */
/**
 * One way an equipped item casts the spell: `entry` is the item's index in the inventory, `id` its
 * entry's id where it has one, `level` the level it casts the spell at, and `dc` the save DC the
 * item prints, absent where the character's own applies. `spend` is what a cast takes: nothing,
 * `cost` of the item's `max` charges, each of up to `extra` more raising the level cast by one, or one of the `count` casts `key` counts in the state's
 * `featureUses`, returned by a `reset` rest.
 */
const itemCastSchema = z.strictObject({
  item: z.string().min(1),
  entry: z.int().min(0),
  id: z.string().min(1).optional(),
  level: z.int().min(0).max(9),
  dc: z.int().min(1).optional(),
  spend: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("free") }),
    z.strictObject({
      kind: z.literal("charges"),
      cost: z.int().min(1),
      max: z.int().min(1),
      extra: z.int().min(1).optional(),
    }),
    z.strictObject({
      kind: z.literal("uses"),
      key: z.string().min(1),
      count: z.int().min(1),
      reset: z.enum(["short", "long"]),
    }),
  ]),
});

export type ItemCast = z.infer<typeof itemCastSchema>;

const sheetSpellFields = {
  name: z.string().min(1),
  source: z.string().min(1).optional(),
  homebrewId: z.string().min(1).optional(),
  prepared: z.boolean(),
  granted: z.literal(true).optional(),
  fromItem: z.string().min(1).optional(),
  itemCasts: z.array(itemCastSchema).min(1).optional(),
  fromGrantor: z.string().min(1).optional(),
  cost: z.strictObject({ amount: z.int().min(1), resource: z.string().min(1) }).optional(),
  uses: z
    .strictObject({
      key: z.string().min(1),
      count: z.int().min(1),
      reset: z.enum(["short", "long"]),
      slot: z.literal(true).optional(),
    })
    .optional(),
  origin: contentRef.optional(),
  pickedFor: z
    .strictObject({
      kind: z.string().min(1),
      ref: contentRef,
      race: contentRef.optional(),
      level: z.int().min(1).max(20).optional(),
    })
    .optional(),
};

const sheetSpellSchema = z.discriminatedUnion("resolved", [
  z.strictObject({
    resolved: z.literal(true),
    ...sheetSpellFields,
    level: z.int().min(0).max(9),
    school: z.string().min(1),
    concentration: z.boolean(),
    ritual: z.boolean(),
    ...spellCastingFactsSchema.shape,
    /** The first `{@damage}` roll the text prints, a cantrip's at its lowest tier. */
    damageDice: z.string().min(1).optional(),
    /** Upstream's `damageInflict`, which names every type the spell deals. */
    damageTypes: z.array(z.string().min(1)).min(1).optional(),
    /** Set where the spell makes a spell attack roll. */
    attack: z.literal(true).optional(),
    /** The abilities upstream's `savingThrow` names for the save the spell forces. */
    saves: z.array(z.enum(ABILITIES)).min(1).optional(),
    /** A cantrip's damage dice from each character level up, lowest first. */
    damageTiers: z
      .array(z.strictObject({ level: z.int().min(1), dice: z.string().min(1) }))
      .min(1)
      .optional(),
    /** A cantrip's beam count from each character level up, lowest first. */
    beamTiers: z
      .array(z.strictObject({ level: z.int().min(1), count: z.int().min(2) }))
      .min(1)
      .optional(),
    /** What each slot level above the spell's adds to `damageDice`. */
    damageUpcast: z.string().min(1).optional(),
    /** The first `{@dice}` roll of a spell tagged as restoring hit points, or the flat amount it prints where it has none. */
    healingDice: z.string().min(1).optional(),
    /** What each slot level above the spell's adds to `healingDice`. */
    healingUpcast: z.string().min(1).optional(),
    /** Set where the spell adds the caster's spellcasting ability modifier to the healing. */
    healingModifier: z.literal(true).optional(),
    /** The temporary hit points a spell tagged as granting them gives: dice, or a flat amount. */
    tempHpDice: z.string().min(1).optional(),
    /** What each slot level above the spell's adds to `tempHpDice`. */
    tempHpUpcast: z.string().min(1).optional(),
    entries: entriesSchema,
  }),
  z.strictObject({ resolved: z.literal(false), ...sheetSpellFields }),
]);

/**
 * A character's spells in the order the definition lists them, each resolved against
 * its catalog or homebrew row. A reference nothing answers keeps its stored name,
 * marked unresolved, so the sheet shows what went missing rather than dropping it.
 *
 * A projection of a character rather than a catalog row, it lives here for the reason
 * `features.ts` gives.
 */
export const characterSpellsSchema = z.strictObject({ spells: z.array(sheetSpellSchema) });

export type SheetSpell = z.infer<typeof sheetSpellSchema>;
export type CharacterSpells = z.infer<typeof characterSpellsSchema>;

/** Every string in `value`, joined; the text of a spell's entries as one string. */
function textOf(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(textOf).join(" ");
  if (value && typeof value === "object") return Object.values(value).map(textOf).join(" ");
  return "";
}

/**
 * Whether a spell row can be cast on its caster and lasts: it is not instantaneous, and it is
 * either cast on the caster, forces no saving throw, spell attack or damage on its target, or
 * names a willing creature or the caster as a target. A spell upstream tags no further, so this
 * reads the row's own fields: its duration, range, and what it makes a creature roll or take.
 */
export function spellLastsOnCaster(json: Record<string, unknown>): boolean {
  const lasts = spellCastingFacts(json).duration?.some(
    ({ type, ends }) =>
      type === "timed" || type === "special" || (type === "permanent" && ends?.includes("dispel")),
  );
  if (!lasts) return false;
  const text = textOf(json.entries).replace(/\{@\w+ ([^}|]*)[^}]*\}/g, "$1");
  return (
    spellCastingFacts(json).range?.distance?.type === "self" ||
    !(json.savingThrow || json.spellAttack || json.damageInflict) ||
    /\b(yourself|willing)/i.test(text)
  );
}
