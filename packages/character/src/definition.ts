import { ABILITIES, GRIPS, PROFICIENCY_LEVELS, SIZES } from "@dnd/rules";
import { z } from "zod";
import { optionSpellChoice } from "./featureSpellModifiers.ts";
import { houseRulesSchema } from "./houseRules.ts";
import {
  entryKey,
  featureKey,
  isUnique,
  optionalFeaturePickKey,
  refKey,
  spellBlockKey,
} from "./keys.ts";
import {
  abilitySchema,
  contentRefSchema,
  deityRefSchema,
  editionSchema,
  entryRefSchema,
  featureKeySchema,
} from "./refs.ts";

/**
 * One level, in the order it was taken. A level count per class would make Wizard 1 /
 * Fighter 1 and Fighter 1 / Wizard 1 the same record, where the second is worth 2 more
 * hit points under the rule that the first level takes its die's highest face.
 *
 * `subclass` sits on the level it was chosen at, so a class names it once.
 */
export const MAX_HIT_POINT_GAIN = 999;

/** The most levels a character holds, across every class. */
export const MAX_LEVEL = 20;

const levelEntrySchema = z.strictObject({
  class: entryRefSchema,
  /**
   * The `subclasses` row's own name — `Fiend Patron`, not the `Fiend` its features and
   * tags spell. A character names a row by that row's key, and the short name keys no
   * `subclasses` row; it keys the features instead, and the catalog carries it as
   * `subclasses.short_name` so a sheet reaches them through the subclass. The level's
   * own class supplies the other two parts of that key. A homebrew subclass is its id.
   */
  subclass: entryRefSchema.optional(),
  /**
   * The hit point gain taken in place of the class table's fixed value: a roll of the hit
   * die, or a number the player typed. A gain the die cannot make is a departure to record
   * rather than a value to refuse, so the bound sits far past any die; it keeps a summed
   * maximum a safe integer the derived schema can parse.
   */
  rolled: z.int().min(-MAX_HIT_POINT_GAIN).max(MAX_HIT_POINT_GAIN).optional(),
  /**
   * Set where the player typed `rolled`, which a number within the die's range cannot tell
   * from a roll. A level saved without it reads by range.
   */
  typed: z.literal(true).optional(),
});

const LEVELING_MODES = ["xp", "milestone"] as const;

const SCORE_RANGE = "A score is a whole number from 1 to 30.";

/** Exhaustive: a record keyed by an enum requires every ability to be present. */
export const abilityScoresSchema = z.record(
  abilitySchema,
  z.int({ error: SCORE_RANGE }).min(1, { error: SCORE_RANGE }).max(30, { error: SCORE_RANGE }),
);

/**
 * An increase kept beside the score it raises rather than added into it, so a race change
 * takes back exactly what the old race gave. `grantedBy` names the definition's own `race`
 * or `background`, which a subrace merges into, or an Ability Score Improvement taken at
 * the character level `level`: `class` where a classic character raised scores with it,
 * `feat` where the feat taken there raised them. A race's or background's increase states
 * no level, so one stored before improvements were recorded reads as it always did. Some old
 * races lower a score, so `amount` may be negative.
 */
const abilityIncreaseSchema = z
  .strictObject({
    ability: abilitySchema,
    amount: z.int().refine((amount) => amount !== 0, { error: "an increase of 0 raises nothing" }),
    grantedBy: z.enum(["race", "background", "class", "feat"]),
    level: z.int().min(1).max(20).optional(),
  })
  .refine(
    (increase) =>
      (increase.level === undefined) ===
      (increase.grantedBy === "race" || increase.grantedBy === "background"),
    { error: "an improvement's increase names its level, and a race's or background's none" },
  );

const proficiencyLevelSchema = z.enum(PROFICIENCY_LEVELS);

/** A flat homebrew skill's base where no ability governs it: a number the player sets on the character. */
export const flatSkillBonusSchema = z.int();

/**
 * One skill, and how proficient the character is in it. `onGrant` marks expertise the player
 * stepped a feat's granted proficiency up to: it counts only while a feat still grants the
 * skill, since expertise needs proficiency, and comes back if one grants it again.
 */
const skillProficiencySchema = z.strictObject({
  ref: contentRefSchema,
  level: proficiencyLevelSchema,
  onGrant: z.literal(true).optional(),
  flat: flatSkillBonusSchema.optional(),
});

/**
 * A tool, named rather than referenced: proficiency in `Artisan's Tools` names the whole
 * group, which upstream spells as an item type rather than an `items` row. The level is
 * here because expertise reaches tools — a rogue takes it in Thieves' Tools — and that is
 * what separates this field from `armor` and `weapons`.
 */
const toolProficiencySchema = z.strictObject({
  name: z.string().min(1),
  level: proficiencyLevelSchema,
});

/**
 * The two halves are shaped differently because what they hold is. A skill and a language
 * are catalog rows, doubled across the editions and further still by every setting that
 * reprints them — `Common` is seven rows — so a name alone picks one arbitrarily and no
 * `{@skill}` or `{@language}` token can resolve against it.
 *
 * `armor` and `weapons` stay strings because they are categories an item's `type` names
 * rather than rows: `Light` covers every suit of light armor, where a reference would
 * name one suit and grant proficiency in nothing else.
 */
const proficienciesSchema = z.strictObject({
  savingThrows: z.array(abilitySchema),
  skills: z
    .array(skillProficiencySchema)
    .refine((skills) => isUnique(skills, (skill) => refKey(skill.ref)), {
      error: "the same skill is listed twice",
    }),
  armor: z.array(z.string().min(1)),
  weapons: z.array(z.string().min(1)),
  tools: z.array(toolProficiencySchema).refine((tools) => isUnique(tools, (tool) => tool.name), {
    error: "the same tool is listed twice",
  }),
  languages: z.array(contentRefSchema).refine((languages) => isUnique(languages, refKey), {
    error: "the same language is listed twice",
  }),
});

/**
 * `carried` is a flag on the entry, not a reference, so the weight sum asks only whether a
 * thing is on the character. Two rows may hold the same `ref`, so naming a container means
 * naming an entry, and an entry carries an `id` only once something is placed in it.
 * `inside` is that id: the entry sits in a container, one level deep, and an entry stored
 * before containers existed names none. Whether the contents still weigh anything is the
 * container item's own rule, read from the catalog by `carriedWeight`.
 *
 * It is not `equipped`, which means worn or wielded: a rope in the pack is carried and
 * unequipped, a sword left in the cart is neither. A wielded sword is always on the
 * character, so the refinement refuses an equipped entry left behind.
 *
 * It defaults true where the other flags default false: an entry naming no container is
 * a thing the character has on them.
 *
 * `grip` is how a versatile weapon is held, and absent reads as one-handed. The stored grip
 * survives a shield going on, so it comes back once the shield comes off.
 *
 * `variant` names a `magicvariant` the API expands against `ref` at read time — `+1
 * Chain Mail` is stored as a `Chain Mail` ref and a `+1 Weapon` variant, never as the
 * expanded item, so a catalog rebuild still updates it. It pairs only with a catalog
 * `ref`: expansion reads the base item's own fields in the shape `inherits` expects, and
 * a homebrew row does not carry them.
 *
 * `variantOverride` is the code of the requirement the pair failed when the table held it
 * anyway, and absent on a pair the rules allow. A code carries no wording, so the sheet
 * words it at read time; an entry saved before codes holds the refusal's text as a string,
 * which the sheet shows as written. It rides on its own entry, so another entry of the same
 * variant is still checked as printed.
 */
const VARIANT_OVERRIDE_CODES = ["requirements"] as const;

const variantOverrideSchema = z.union([
  z.strictObject({ code: z.enum(VARIANT_OVERRIDE_CODES) }),
  z.string().min(1),
]);

const inventoryEntrySchema = z
  .strictObject({
    ref: entryRefSchema,
    id: z.string().min(1).optional(),
    inside: z.string().min(1).optional(),
    variant: contentRefSchema.optional(),
    variantOverride: variantOverrideSchema.optional(),
    quantity: z.int().min(1).default(1),
    /** The maximum charges the table gives this item in place of the ones the catalog prints. */
    chargesMax: z.int().min(1).optional(),
    carried: z.boolean().default(true),
    equipped: z.boolean().default(false),
    attuned: z.boolean().default(false),
    grip: z.enum(GRIPS).optional(),
    abilityPicks: z.array(abilitySchema).max(ABILITIES.length).optional(),
    proficiencyPick: z.string().min(1).optional(),
    languagePick: contentRefSchema.optional(),
  })
  .refine((entry) => entry.carried || !entry.equipped, {
    error: "an item is equipped but not carried",
  })
  .refine((entry) => entry.variant === undefined || !("homebrewId" in entry.ref), {
    error: "a magic variant expands a catalog base item, not a homebrew one",
  })
  .refine((entry) => entry.variantOverride === undefined || entry.variant !== undefined, {
    error: "a variant override needs a variant",
  });

/**
 * What entitled a pick, in the shape the table holding that entitlement is keyed on.
 *
 * A subclass names its class because `subclass_optional_features` keys on both, and 124
 * of the 198 upstream subclass rows answer to more than one class — `Path of the
 * Berserker` (PHB) to `Barbarian` (PHB) and `Barbarian` (XPHB) alike.
 */
const classGrantor = z.strictObject({ kind: z.literal("class"), ref: entryRefSchema });

const subclassGrantor = z.strictObject({
  kind: z.literal("subclass"),
  ref: contentRefSchema,
  class: contentRefSchema,
});

/**
 * What entitled an optional feature. One option grants another as readily as a feat does:
 * `Superior Technique` (TCE) is a fighting style that grants a maneuver. No background
 * and no race grants an option at the pinned tag, so neither is a kind a pick can store.
 */
export const optionalFeatureGrantorSchema = z.discriminatedUnion("kind", [
  classGrantor,
  // A homebrew subclass states its own counts, under a catalog class or a homebrew one.
  subclassGrantor.extend({ ref: entryRefSchema, class: entryRefSchema }),
  z.strictObject({ kind: z.literal("feat"), ref: entryRefSchema }),
  z.strictObject({ kind: z.literal("optionalFeature"), ref: entryRefSchema }),
]);

/**
 * What entitled a feat. A class and a subclass grant one as they grant an option —
 * `Fighting Style` on the `Fighter` (XPHB) table at level 1, `Additional Fighting Style`
 * on `Champion` (XPHB) at 7 — so those two branches are `optionalFeatureGrantorSchema`'s
 * own rather than a second spelling of them.
 *
 * Three more grant a feat and no option, which is why `optionalFeatureGrantorSchema`
 * carries none of them: 74 backgrounds, the `Custom Lineage` (TCE) and `Human` (XPHB)
 * races, and the `Variant` subrace of `Human` (PHB). A subrace names its race for the
 * reason a subclass names its class — `(name, source)` alone collides across the 98
 * upstream rows.
 *
 * No feat and no optional feature grants a feat at the pinned tag, so neither is a kind
 * this union carries.
 */
const featGrantorSchema = z.discriminatedUnion("kind", [
  classGrantor,
  subclassGrantor,
  z.strictObject({ kind: z.literal("background"), ref: entryRefSchema }),
  z.strictObject({ kind: z.literal("race"), ref: entryRefSchema }),
  z.strictObject({
    kind: z.literal("subrace"),
    ref: contentRefSchema,
    race: contentRefSchema,
  }),
]);

const spellRowGrantors = [
  z.strictObject({ kind: z.literal("race"), ref: contentRefSchema }),
  z.strictObject({ kind: z.literal("subrace"), ref: contentRefSchema, race: contentRefSchema }),
  z.strictObject({ kind: z.literal("background"), ref: contentRefSchema }),
  z.strictObject({ kind: z.literal("feat"), ref: contentRefSchema }),
  z.strictObject({ kind: z.literal("optionalFeature"), ref: contentRefSchema }),
] as const;

/**
 * The row a spell pick was made for, where a race, subrace, background, feat or optional
 * feature offers it rather than the class, so the pick counts against that row's offer
 * and never the class's. A subrace names its race, as a feat's grantor does. Each branch
 * takes a catalog reference where `featGrantorSchema`'s takes an entry, since a homebrew
 * row offers no picks. A class or subclass feature names its class and level, since
 * `Magical Secrets` (PHB) is one row at each of three.
 */
const spellPickGrantorSchema = z.discriminatedUnion("kind", [
  ...spellRowGrantors,
  z.strictObject({
    kind: z.literal("classFeature"),
    ref: contentRefSchema,
    class: contentRefSchema,
    level: z.int().min(1).max(MAX_LEVEL),
    subclass: z
      .strictObject({ shortName: z.string().min(1), source: z.string().min(1) })
      .optional(),
  }),
]);

/**
 * The row a spell block choice was made for: any row a pick can name, and a subclass, whose
 * picks name no row but whose alternative blocks can still be chosen from.
 */
const spellBlockGrantorSchema = z.discriminatedUnion("kind", [
  ...spellRowGrantors,
  subclassGrantor,
]);

/**
 * Which of a row's alternative `additionalSpells` blocks applies, by its position in the
 * row — the Drow lineage of the 2024 elf, the land of a Circle of the Land druid. A choice
 * for a row the character no longer holds stays stored and applies nothing, as
 * `featureChoices` does.
 */
const spellBlockChoiceSchema = z.strictObject({
  grantor: spellBlockGrantorSchema,
  block: z.int().min(0),
});

const spellEntrySchema = z.strictObject({
  ref: entryRefSchema,
  prepared: z.boolean().default(false),
  /** Set where a class, subclass, race, background or feat gives it, and absent on a pick. */
  granted: z.literal(true).optional(),
  /** The class that granted it, for save DC and slot bookkeeping when multiclassed. */
  origin: contentRefSchema.optional(),
  pickedFor: spellPickGrantorSchema.optional(),
  /**
   * The character level whose level-up picked it, so removing that level takes it back. Not
   * `level`, which a reader takes for the spell's own. A pick made anywhere else states none.
   */
  pickedAt: z.int().min(1).max(MAX_LEVEL).optional(),
});

const pickedNamesSchema = z
  .array(z.string().trim().toLowerCase().min(1))
  .refine((names) => isUnique(names, String), { error: "the same name is picked twice" })
  .optional();

/**
 * What the player picked where a feat's own fields offer a choice, by the field each pick
 * lands in, a name lowercased as upstream writes it: `perception` for `Observant` (XPHB),
 * `fire` for `Dragonscarred` (FRHoF). A pick the feat does not offer grants nothing, so a
 * stale one stays stored and is ignored, as `raceResistance` is.
 *
 * `humanoids` holds the two races an `enemy` pick of `HUMANOID_ENEMY` names, one while the
 * player has named only one.
 *
 * `ability` holds the increases of a feat taken outside an improvement, such as one added
 * from search. One taken at an improvement places its increases in `abilityIncreases` at
 * that level, so the refinement on the entry refuses both.
 */
const featPicksSchema = z.strictObject({
  savingThrows: z
    .array(abilitySchema)
    .refine((abilities) => isUnique(abilities, String), {
      error: "the same saving throw is picked twice",
    })
    .optional(),
  skills: pickedNamesSchema,
  expertise: pickedNamesSchema,
  tools: pickedNamesSchema,
  languages: pickedNamesSchema,
  weapons: pickedNamesSchema,
  resist: pickedNamesSchema,
  enemy: pickedNamesSchema,
  terrain: pickedNamesSchema,
  option: pickedNamesSchema,
  humanoids: z
    .array(z.string().trim().toLowerCase().min(1))
    .max(2)
    .refine((names) => isUnique(names, String), { error: "the same race is named twice" })
    .optional(),
  ability: z
    .array(
      z.strictObject({
        ability: abilitySchema,
        amount: z
          .int()
          .refine((amount) => amount !== 0, { error: "an increase of 0 raises nothing" }),
      }),
    )
    .optional(),
});

/**
 * One feat, what entitled it, and the level that spent that entitlement — a character
 * level, which is a position in `levels` rather than the grantor's own level a
 * multiclass character reaches later. The level tells two takings of a repeatable feat
 * apart: `Ability Score Improvement` (XPHB) taken twice is one reference under one
 * grantor. A background or a race grants at creation and states no level.
 *
 * A fighting style reaches this list on a 2024 character and `optionalFeatures` on a
 * classic one — `Archery` (XPHB) is an `FS` feat where `Archery` (PHB) is an `FS:F`
 * option — so both say which class entitlement the pick spends.
 *
 * A definition written before the grantor existed holds bare references, so an entry
 * that parses as one is read as a feat whose entitlement nothing recorded.
 */
const featEntrySchema = z.preprocess(
  (entry) => (entryRefSchema.safeParse(entry).success ? { ref: entry } : entry),
  z
    .strictObject({
      ref: entryRefSchema,
      grantedBy: featGrantorSchema.optional(),
      level: z.int().min(1).max(20).optional(),
      picks: featPicksSchema.optional(),
    })
    .refine((entry) => entry.level === undefined || entry.picks?.ability === undefined, {
      error: "a feat taken at an improvement places its increases in abilityIncreases",
    }),
);

const optionalFeatureEntrySchema = z
  .strictObject({
    ref: entryRefSchema,
    /**
     * The code the catalog keys on — `FS:F`, `MV:B` — rather than the label a sheet
     * prints. 9 of the 213 upstream options carry more than one, `Dueling` (PHB) under all
     * four fighting-style classes, so the type says which entitlement a pick spends.
     */
    featureType: z.string().min(1),
    grantedBy: optionalFeatureGrantorSchema,
    /**
     * The character level whose level-up picked it, as a feat's `level` is, so removing that
     * level takes it back. A pick made anywhere else states none.
     */
    level: z.int().min(1).max(MAX_LEVEL).optional(),
    /**
     * The spell this taking improves, where the option has the player choose one each time it is
     * taken, as `Agonizing Blast` (XPHB) does a cantrip. Absent until the player chooses.
     */
    spell: contentRefSchema.optional(),
  })
  .refine((pick) => pick.spell === undefined || optionSpellChoice(pick.ref) !== undefined, {
    error: "only an option taken once per spell chooses a spell",
  });

/**
 * What the player chose where a class or subclass feature offers a choice: the options taken
 * from a feature that offers a choice of the features beside it — `Bear` (PHB) from `Totem
 * Spirit` (PHB) — or of the creature it grants — `Beast of the Sky` (TCE) from `Primal
 * Companion` (TCE) — and the picks of one that grants a proficiency of the player's choosing, as
 * a feat's `picks` hold them — two skills for `Expertise` (PHB). A choice whose feature the
 * character no longer has stays stored and applies nothing, so taking the feature back
 * restores it.
 */
const featureChoiceSchema = z
  .strictObject({
    feature: featureKeySchema,
    options: z
      .array(contentRefSchema)
      .refine((options) => isUnique(options, refKey), { error: "the same option is taken twice" })
      .default([]),
    picks: featPicksSchema.optional(),
  })
  .refine((choice) => choice.options.length > 0 || choice.picks !== undefined, {
    error: "a feature's choice takes an option or a pick",
  });

/**
 * Coins, counted per denomination. A single converted total would lose which coins the
 * character holds, and a party splitting treasure divides the coins rather than the
 * total. Exchanging denominations is a rule, and belongs in `@dnd/rules` the day
 * something needs it. A count may go below zero, so a character can carry a debt.
 */
const moneySchema = z
  .strictObject({
    copper: z.int().default(0),
    silver: z.int().default(0),
    electrum: z.int().default(0),
    gold: z.int().default(0),
    platinum: z.int().default(0),
  })
  .prefault({});

/** Damage types or conditions, lowercased as upstream writes them, each once. */
const defenseNamesSchema = z
  .array(z.string().trim().toLowerCase().min(1))
  .refine((names) => isUnique(names, String), { error: "the same name is listed twice" })
  .default([]);

/** The boxes the printed sheet has, each absent until a player fills it in. */
const appearanceSchema = z
  .strictObject({
    age: z.string().min(1).optional(),
    height: z.string().min(1).optional(),
    weight: z.string().min(1).optional(),
    eyes: z.string().min(1).optional(),
    skin: z.string().min(1).optional(),
    hair: z.string().min(1).optional(),
  })
  .prefault({});

/**
 * Who the character is, in the player's words: the printed sheet's four personality boxes
 * and the backstory under them, each absent until written. Stored as typed, line breaks kept.
 */
const backstorySchema = z
  .strictObject({
    personalityTraits: z.string().min(1).optional(),
    ideals: z.string().min(1).optional(),
    bonds: z.string().min(1).optional(),
    flaws: z.string().min(1).optional(),
    story: z.string().min(1).optional(),
  })
  .prefault({});

const hasUniqueIds = (items: { id: string }[]) => isUnique(items, (item) => item.id);

/**
 * Whatever the player writes down, in titled sections of notes, each stored verbatim. An id
 * names a section or a note apart from its position, so an edit in flight still lands on
 * its own box after an earlier one is removed. A blank title or an empty note stays
 * stored, as a box just added holds one.
 */
export const noteSectionSchema = z.strictObject({
  id: z.string().min(1),
  title: z.string(),
  notes: z
    .array(z.strictObject({ id: z.string().min(1), text: z.string() }))
    .refine(hasUniqueIds, { error: "two notes in one section share an id" }),
});

/**
 * A definition written before sections held its notes as one string, which reads as one
 * section holding it as one note, or as no sections where it holds only whitespace — the
 * sheet showed that as no notes. The ids are fixed, so each read of a definition still
 * holding the string gives the same ones.
 */
const fromNotesString = (notes: unknown) => {
  if (typeof notes !== "string") return notes;
  if (notes.trim() === "") return [];
  return [{ id: "notes", title: "Notes", notes: [{ id: "notes", text: notes }] }];
};

/**
 * A value the character holds against the rules as printed, and why, noted where the
 * player took a path the rules do not offer. `field` is the value's path through the
 * definition — `abilityScores.str`, `race` — so a sheet can mark the value it names.
 * The schema never judges legality; a departure records one rather than refusing it.
 */
const departureSchema = z.strictObject({
  field: z.string().min(1),
  note: z.string().min(1),
});

export const characterDefinitionSchema = z.strictObject({
  name: z.string().min(1, { error: "A character needs a name." }),
  edition: editionSchema,
  levels: z
    .array(levelEntrySchema)
    .min(1)
    .max(MAX_LEVEL)
    .refine(
      (levels) =>
        isUnique(
          levels.filter((level) => level.subclass !== undefined),
          (level) => entryKey(level.class),
        ),
      { error: "a class names a subclass on more than one level" },
    ),
  /**
   * How the character advances: by experience points, or by milestone, when the DM says.
   * Absent reads as experience. A milestone character keeps its
   * stored total, so switching back restores it.
   */
  leveling: z.enum(LEVELING_MODES).default("xp"),
  /** The experience point total, never the progress toward the next level. */
  experience: z.int().min(0).default(0),
  race: entryRefSchema,
  /**
   * The subrace's own name — `High`, not `Elf (High)`. The race supplies the other two
   * parts of the `subraces` key, because `(name, source)` alone collides three times
   * across the 98 upstream rows.
   *
   * An absent `subrace` is a race taken plain, which is all a character can store for
   * the five `PHB` races whose base variant upstream leaves unnamed: their row is keyed
   * on the empty string, and a reader reaches it from the race. A homebrew subrace is its id.
   */
  subrace: entryRefSchema.optional(),
  /**
   * The size the player picked where the race offers more than one, such as Small or
   * Medium for `Human` (XPHB). Where it is absent or names a size the race does not
   * offer, the derived block takes the race's largest: a race change ignores a pick
   * rather than clearing it, so changing back restores it.
   */
  size: z.enum(SIZES).optional(),
  /**
   * The damage type the player picked where the race offers a choice of resistance, such
   * as `fire` for `Dragonborn` (PHB). A pick the race does not offer grants nothing, so a
   * race change ignores it rather than clearing it, as `size` does.
   */
  raceResistance: z.string().trim().toLowerCase().min(1).optional(),
  /**
   * Resistances and immunities the player added by hand, kept apart from what the race and
   * the items grant, so a race or item change never takes one back and a derived one never
   * reads as removable.
   */
  addedDefenses: z
    .strictObject({
      resistances: defenseNamesSchema,
      damageImmunities: defenseNamesSchema,
      conditionImmunities: defenseNamesSchema,
    })
    .prefault({}),
  background: entryRefSchema,
  /** The scores before any increase: what the array, point buy, roll or the player set. */
  abilityScores: abilityScoresSchema,
  abilityIncreases: z.array(abilityIncreaseSchema).default([]),
  proficiencies: proficienciesSchema,
  inventory: z.array(inventoryEntrySchema).superRefine((entries, context) => {
    const byId = new Map(
      entries.flatMap((entry) => (entry.id ? [[entry.id, entry] as const] : [])),
    );
    if (byId.size !== entries.filter((entry) => entry.id).length) {
      context.addIssue({ code: "custom", message: "two inventory entries share an id" });
    }
    for (const entry of entries) {
      if (entry.inside === undefined) continue;
      const holder = byId.get(entry.inside);
      if (!holder || holder === entry || holder.inside !== undefined) {
        context.addIssue({
          code: "custom",
          message: "an item sits in an entry that is missing, itself, or already inside another",
        });
      }
    }
  }),
  spells: z.array(spellEntrySchema),
  spellBlocks: z
    .array(spellBlockChoiceSchema)
    .refine((choices) => isUnique(choices, (choice) => spellBlockKey(choice.grantor)), {
      error: "the same row's spell block is chosen twice",
    })
    .default([]),
  /**
   * The 2024 ruleset repeats `Ability Score Improvement` (XPHB), so the list accepts a
   * duplicate that a uniqueness rule would make unstorable.
   */
  feats: z.array(featEntrySchema).default([]),
  optionalFeatures: z
    .array(optionalFeatureEntrySchema)
    .refine((picks) => isUnique(picks, optionalFeaturePickKey), {
      error: "the same option is picked twice under one feature type, or for the same spell",
    })
    .default([]),
  featureChoices: z
    .array(featureChoiceSchema)
    .refine((choices) => isUnique(choices, (choice) => featureKey(choice.feature)), {
      error: "the same feature's choice is stored twice",
    })
    .default([]),
  /**
   * The base weapons the character has mastery with, such as `Longsword` (XPHB) — a kind
   * of weapon rather than a weapon held, so a second longsword is covered too. How many the
   * classes allow is derived, and a count past it stays stored: the sheet warns, as it does
   * past the attunement limit.
   */
  weaponMasteries: z
    .array(contentRefSchema)
    .refine((masteries) => isUnique(masteries, refKey), {
      error: "the same weapon is chosen twice",
    })
    .default([]),
  /**
   * The beasts a 2024 druid knows to take with Wild Shape, as catalog rows. How many the level
   * allows is derived, and a count past it stays stored, as with weapon masteries.
   */
  knownForms: z
    .array(contentRefSchema)
    .refine((forms) => isUnique(forms, refKey), { error: "the same form is known twice" })
    .default([]),
  deity: deityRefSchema.optional(),
  /**
   * Free text rather than an enum: the 2024 ruleset drops alignment from character
   * creation, and a setting is free to invent its own, so a closed list would make a
   * legal character unstorable.
   */
  alignment: z.string().min(1).optional(),
  money: moneySchema,
  appearance: appearanceSchema,
  backstory: backstorySchema,
  notes: z
    .preprocess(
      fromNotesString,
      z.array(noteSectionSchema).refine(hasUniqueIds, { error: "two note sections share an id" }),
    )
    .default([]),
  houseRules: houseRulesSchema,
  /**
   * The sources this character's pickers and searches leave out, on top of the ones
   * Settings turned off. Absent follows Settings alone; a source it adds later is on,
   * since the list names what is off. A row the character already references still
   * resolves.
   */
  excludedSources: z
    .array(z.string().min(1))
    .refine((sources) => isUnique(sources, (source) => source), {
      error: "the same source is excluded twice",
    })
    .optional(),
  departures: z.array(departureSchema).default([]),
  /**
   * What the user typed over a derived field, keyed by the field's path through the
   * derived block — `armorClass`, `abilityModifiers.dex`, `skills.Stealth|XPHB.modifier`
   * — for `deriveCharacter` to fold into its `manual`. Sparse: an absent key is no
   * override, and deleting one restores the computed value.
   */
  overrides: z.record(z.string().min(1), z.unknown()).default({}),
});

/**
 * A stored character, as an endpoint returns it. `name`, `edition` and `level` are
 * projections of `definition` the database computed on write; `raceSummary` and
 * `classSummary` are computed on read, naming any homebrew race or class, so a caller
 * never re-derives them.
 */
export const characterRecordSchema = z.strictObject({
  id: z.string(),
  name: z.string(),
  edition: editionSchema,
  level: z.int().min(1),
  raceSummary: z.string(),
  classSummary: z.string(),
  definition: characterDefinitionSchema,
  /** When the uploaded portrait last changed, null where the character has none. */
  portraitUpdatedAt: z.iso.datetime().nullable(),
  /** Whether the portrait an upload or removal displaced can be restored. */
  hasPreviousPortrait: z.boolean(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export type CharacterRecord = z.infer<typeof characterRecordSchema>;

export type CharacterDefinition = z.infer<typeof characterDefinitionSchema>;
