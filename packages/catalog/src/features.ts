/**
 * What a character has gained, grouped by what granted it: each class and subclass, the
 * race, the background, the feats and the optional features. A feature carries its
 * catalog row's own `entries` for the token renderer. A reference that resolves to
 * nothing carries the stored name and source instead, so the sheet can show what went
 * missing rather than drop it.
 *
 * A projection of a character rather than a catalog row, it lives here because it
 * carries `entriesSchema` and `packages/character` depends on `rules` alone.
 */
import { ABILITIES } from "@dnd/rules";
import { z } from "zod";
import { entriesSchema } from "./entry.ts";

const refSchema = z.strictObject({ name: z.string().min(1), source: z.string().min(1) });

/**
 * What a feature such as `Totem Spirit` (PHB) offers: the key a definition stores the choice
 * under, which `@dnd/character`'s `featureKeySchema` validates on the way back in, how many
 * options it lets a character take, and every option, taken or not.
 */
const featureChoiceSchema = z.strictObject({
  feature: z.strictObject({
    ...refSchema.shape,
    className: z.string().min(1),
    classSource: z.string().min(1),
    subclass: z
      .strictObject({ shortName: z.string().min(1), source: z.string().min(1) })
      .optional(),
    level: z.int().min(1).max(20),
  }),
  count: z.int().min(1),
  options: z.array(refSchema),
});

/**
 * What a feature such as `Expertise` (PHB) asks the player to pick: the key a definition
 * stores the picks under, and each offer's `count` names, each landing in one of `fields`,
 * from `from` or, where it is `null`, the field's own pool. `orAny` names fields that take
 * any name of their own pool past `from`. `types` restricts a pick of tools to those kinds, and
 * `expertise` marks skills whose proficiency the pick doubles.
 */
const featurePicksSchema = z.strictObject({
  feature: featureChoiceSchema.shape.feature,
  offers: z
    .array(
      z.strictObject({
        fields: z
          .array(
            z.enum([
              "savingThrows",
              "skills",
              "expertise",
              "tools",
              "languages",
              "weapons",
              "enemy",
              "terrain",
              "option",
            ]),
          )
          .min(1),
        count: z.int().min(1),
        from: z.array(z.string()).nullable(),
        orAny: z.array(z.enum(["skills", "expertise", "tools", "languages"])).optional(),
        ifProficientIn: z.enum(ABILITIES).optional(),
        types: z.array(z.enum(["artisan", "instrument", "gaming", "other"])).optional(),
        expertise: z.literal(true).optional(),
      }),
    )
    .min(1),
});

/**
 * `level` is the class level a class or subclass feature arrives at, or the character
 * level a feat was taken at. `featureType` is the code an optional feature was picked
 * under — `FS:F`, `MV:B` — since one option can be offered under several.
 */
const featureFields = {
  name: z.string().min(1),
  source: z
    .string()
    .min(1)
    .optional()
    .describe("Absent on a homebrew reference, resolved or not, since homebrew names no source"),
  level: z.int().min(1).max(20).optional(),
  featureType: z.string().min(1).optional(),
  choice: featureChoiceSchema.optional(),
  picks: featurePicksSchema.optional(),
};

/**
 * A feature's limited uses, as the content build reads them from its text: `count` uses.
 * `short` uses return on any rest; `long` uses only on a long rest. `key` names the feature
 * in the state's `featureUses`, which counts the uses spent.
 */
const limitedUsesSchema = z.strictObject({
  key: z.string().min(1),
  count: z.int().min(1),
  reset: z.enum(["short", "long", "manual"]),
  restoredBy: z.enum(["initiative", "soulTrinket"]).optional(),
  part: z.enum(["conjuring", "recovery", "infusion"]).optional(),
});

const sheetFeatureSchema = z.discriminatedUnion("resolved", [
  z.strictObject({
    resolved: z.literal(true),
    ...featureFields,
    entries: entriesSchema,
    uses: limitedUsesSchema.optional(),
    otherUses: z.array(limitedUsesSchema).optional(),
    usesKey: z
      .string()
      .min(1)
      .optional()
      .describe(
        "A homebrew trait's entry in the state's featureUses: a race's and its subrace's traits of one name share a name and source, so this tells whose uses are whose",
      ),
  }),
  z.strictObject({ resolved: z.literal(false), ...featureFields }),
]);

const FEATURE_ORIGINS = [
  "class",
  "subclass",
  "race",
  "background",
  "feat",
  "optionalFeature",
] as const;

/**
 * `name` is the class, subclass, race or background the group came from. The feat and
 * optional-feature groups gather several grantors, so they carry none. `class` is the
 * class whose levels a class or subclass group counts, since a display name or a
 * subclass name repeats across classes and sources.
 */
const featureGroupSchema = z.strictObject({
  origin: z.enum(FEATURE_ORIGINS),
  name: z.string().min(1).optional(),
  class: z.union([refSchema, z.strictObject({ homebrewId: z.string().min(1) })]).optional(),
  features: z.array(sheetFeatureSchema),
});

export const characterFeaturesSchema = z.strictObject({ groups: z.array(featureGroupSchema) });

export type SheetFeature = z.infer<typeof sheetFeatureSchema>;
export type LimitedUses = z.infer<typeof limitedUsesSchema>;
export type FeatureGroup = z.infer<typeof featureGroupSchema>;
export type FeatureOrigin = (typeof FEATURE_ORIGINS)[number];
export type CharacterFeatures = z.infer<typeof characterFeaturesSchema>;
