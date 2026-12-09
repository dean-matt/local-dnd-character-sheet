import {
  ADVANTAGE_MODES,
  ADVANTAGE_ROLLS,
  ENCUMBRANCE_TIERS,
  GRIPS,
  HIT_DICE,
  SENSES,
  SIZES,
} from "@dnd/rules";
import { z } from "zod";
import { derivedSchema } from "./derivedField.ts";
import {
  dieSizeSchema,
  effectEndSchema,
  HIT_DIE_CONDITIONS,
  spellFilterSchema,
  spellPickSchema,
  USES_PARTS,
  USES_RESTORED_BY,
  usesRefreshSchema,
} from "./featureMechanics.ts";
import {
  abilitySchema,
  contentRefSchema,
  editionSchema,
  entryRefSchema,
  featureKeySchema,
} from "./refs.ts";

/**
 * Feet per round, by movement mode. Every race grants a walking speed, so `walk` is
 * required and the rest stay absent until a race grants them. No upstream race grants a
 * burrowing speed, so an override is the only thing that reaches `burrow`.
 *
 * Upstream spells a mode equal to the walking speed as `true`, which the caller resolves.
 */
const speedSchema = z.strictObject({
  walk: z.int().min(0),
  burrow: z.int().min(0).optional(),
  climb: z.int().min(0).optional(),
  fly: z.int().min(0).optional(),
  swim: z.int().min(0).optional(),
});

const grantorsSchema = z.array(z.string().min(1)).min(1);

/** One damage type, condition or proficiency, and every race, item or feat label that grants it. */
const grantSchema = z.strictObject({ name: z.string().min(1), from: grantorsSchema });

const skillGrantSchema = z.strictObject({
  ref: contentRefSchema,
  level: z.enum(["proficient", "expertise"]),
  from: grantorsSchema,
});

/**
 * What feats grant beyond what the definition stores, each with the feats behind it: a
 * saving throw by ability, a skill at the level the feats raise it to, and the rest by the
 * name upstream writes, lowercased. The sheet reads skills, saves, armor and weapons with
 * these added. `toolExpertise` names the tools whose proficiency an expertise pick doubles.
 */
const featGrantsSchema = z.strictObject({
  savingThrows: z.array(z.strictObject({ name: abilitySchema, from: grantorsSchema })),
  skills: z.array(skillGrantSchema),
  tools: z.array(grantSchema),
  languages: z.array(grantSchema),
  armor: z.array(grantSchema),
  weapons: z.array(grantSchema),
  toolExpertise: z.array(grantSchema),
});

/** One sense at the longest range any source grants, with every race, feat or item that grants it. */
const senseSchema = z.strictObject({
  name: z.enum(SENSES),
  range: z.int().min(1),
  from: grantorsSchema,
});

const defensesSchema = z.strictObject({
  resistances: z.array(grantSchema),
  damageImmunities: z.array(grantSchema),
  conditionImmunities: z.array(grantSchema),
  vulnerabilities: z.array(grantSchema),
  /** The race's choice of resistance while the definition stores no pick it offers. */
  resistanceChoice: z
    .strictObject({ from: z.string().min(1), options: z.array(z.string().min(1)).min(1) })
    .nullable(),
});

/**
 * The proficiencies and languages equipped items grant, each as the inventory entry's pick
 * names it, because upstream flags the grant without naming it. Also the skills equipped
 * items name, each with the items behind it. `pending` lists the grants whose pick the entry
 * has not stored; `entry` indexes the definition's `inventory`.
 */
const itemGrantsSchema = z.strictObject({
  skills: z.array(skillGrantSchema),
  proficiencies: z.array(z.strictObject({ name: z.string().min(1), from: z.string().min(1) })),
  languages: z.array(z.strictObject({ name: z.string().min(1), from: z.string().min(1) })),
  pending: z.array(
    z.strictObject({
      entry: z.int().min(0),
      item: z.string().min(1),
      kind: z.enum(["proficiency", "language"]),
    }),
  ),
});

/**
 * One advantage or disadvantage, with what to cite for it — an equipped item, or the load
 * under the encumbrance variant — and its condition if it has one. An `attack` effect's
 * `target` is the ability the attack uses, absent where it marks every attack.
 */
const rollEffectSchema = z.strictObject({
  source: z.string().min(1),
  mode: z.enum(ADVANTAGE_MODES),
  roll: z.enum([...ADVANTAGE_ROLLS, "initiative", "deathSave"]),
  target: z.string().min(1).optional(),
  condition: z.string().min(1).optional(),
});

/**
 * A bonus, or `dice` such as `1d4`, a feature gives one roll while `condition` holds, which the
 * roll adds only where the player says it does.
 */
const rollOptionSchema = z
  .strictObject({
    source: z.string().min(1),
    value: z.int().min(1).optional(),
    dice: z.string().min(1).optional(),
    roll: z.enum(["save", "skill", "check", "initiative"]),
    target: z.string().min(1).optional(),
    condition: z.string().min(1),
  })
  .refine(({ value, dice }) => (value === undefined) !== (dice === undefined), {
    error: "a roll option gives a value or dice, never both or neither",
  });

/** Dice an equipped item adds to a damage roll against a target of one alignment, by that alignment's code. */
const extraDamageSchema = z
  .array(
    z.strictObject({
      source: z.string().min(1),
      dice: z.string().min(1),
      type: z.string().min(1),
      targetAlignment: z.string().min(1),
    }),
  )
  .optional();

/**
 * A trade a feature offers on one attack, such as Sharpshooter's: `attack` and `damage` added,
 * and a critical hit on `critical` or more where it is set, where the player takes it, as
 * `condition` says. A `dice` die joins the attack roll, and `afterRoll` has the player add
 * the die or the `attack` number once the roll is seen.
 */
const attackOptionSchema = z.strictObject({
  source: z.string().min(1),
  attack: z.int(),
  damage: z.int(),
  critical: z.int().min(2).max(19).nullable(),
  dice: z.string().min(1).nullable(),
  afterRoll: z.boolean(),
  oncePerTurn: z.boolean().optional(),
  condition: z.string().min(1),
});

/**
 * Damage a held feature adds to one attack on a hit: `dice`, or a flat `bonus` where `dice`
 * is null, of `type`, or of the weapon's type where that is null. With no `offer` it always
 * lands. An offer lands where the player takes it, as `condition` says: once a turn while an
 * encounter runs where `oncePerTurn` is set, and spending a spell slot where `slot` is, a pact
 * slot alone where `pact` says so, with a die more for each slot level past the first up to
 * `max` dice, and one more `versus` the creatures it names.
 */
const featureDamageSchema = z.strictObject({
  source: z.string().min(1),
  dice: z.string().min(1).nullable(),
  bonus: z.int(),
  type: z.string().min(1).nullable(),
  offer: z
    .strictObject({
      condition: z.string().min(1),
      oncePerTurn: z.boolean(),
      slot: z
        .strictObject({
          max: z.int().min(2),
          versus: z.string().min(1).optional(),
          pact: z.literal(true).optional(),
        })
        .nullable(),
    })
    .nullable(),
});

/**
 * What a held feature adds to the damage or healing roll of a spell it reaches: `bonus` and,
 * where `plusSlotLevel` is set, the level the spell is cast at, or `dice`. With no `offer` it
 * always lands; an offer lands where the player takes it, as the condition says.
 */
const spellModifierSchema = z.strictObject({
  source: z.string().min(1),
  on: z.enum(["damage", "healing"]),
  bonus: z.int(),
  plusSlotLevel: z.boolean(),
  dice: z.string().min(1).nullable(),
  spells: spellFilterSchema,
  offer: z.string().min(1).nullable(),
});

/**
 * What one use of a held feature restores: hit points for `heal`, temporary hit points for
 * `tempHp`, of `dice` rolled plus `bonus`, at least 1. `others` falls on another creature, so
 * the sheet shows the amount and restores nothing to the character; `all` is every hit point of
 * that creature, with no dice or bonus. Under `per`, the dice and
 * bonus land once for each level of the spell slot the player expends, each creature that
 * accepts, each die the player spends from the class pool keyed `pool` (`die` only), or each
 * Hit Die the target has, at most `most` where it is not null, or each level of the spell
 * that fired the event, whose bonus is `necromancy` in place of `bonus` for a Necromancy spell.
 * `on` is the event it waits on in place of a use. `replaces` sets temporary hit points over any the character has.
 */
const featureRestoreSchema = z.strictObject({
  feature: contentRefSchema,
  kind: z.enum(["heal", "tempHp"]),
  dice: z.string().min(1).nullable(),
  bonus: z.int(),
  others: z.boolean(),
  all: z.literal(true).optional(),
  per: z
    .strictObject({
      unit: z.enum(["slotLevel", "spellLevel", "creature", "die", "targetHitDie"]),
      most: z.int().min(1).nullable(),
      pool: z.string().min(1).optional(),
      necromancy: z.int().min(1).optional(),
    })
    .optional(),
  on: z.enum(["zeroHp", "spellKill"]).optional(),
  replaces: z.literal(true).optional(),
});

/**
 * What a held feature adds to a hit die spend that states its `when` condition: `floor`, the
 * least the spend regains, extra `dice` rolled, a `bonus` and the `temporary` hit points it gives.
 */
const hitDieConditionSchema = z.strictObject({
  feature: contentRefSchema,
  when: z.enum(HIT_DIE_CONDITIONS),
  floor: z.int().min(0),
  dice: z.string().min(1).nullable(),
  bonus: z.int(),
  temporary: z.int().min(0),
});

/**
 * The save DC a held feature sets, named `label`: 8 plus the proficiency bonus plus an ability
 * modifier, or the spell save DC of a class.
 */
const featureDcSchema = z.strictObject({
  feature: contentRefSchema,
  label: z.string().min(1),
  saveDc: derivedSchema(z.int()),
});

/**
 * The creature a held feature grants: each of the catalog monsters it offers, with the hit points
 * and Hit Dice it has at the character's level in the feature's class, and `armorClassBonus` where
 * that level raises its armor class above its stat block's. `attackBonus` is the spell
 * attack bonus of that class, which the creature's attacks use; null where it casts no spells.
 */
const companionSchema = z.strictObject({
  feature: featureKeySchema,
  attackBonus: derivedSchema(z.int()).nullable(),
  creatures: z
    .array(
      z.strictObject({
        ref: contentRefSchema,
        hitPoints: derivedSchema(z.int()),
        hitDice: z
          .string()
          .regex(/^\d+d\d+$/)
          .optional(),
        armorClassBonus: z.int().min(1).optional(),
      }),
    )
    .min(1),
});

/**
 * The beast a held feature lets the player pick, as Ranger's Companion (PHB) does: any catalog
 * beast of challenge rating `maxCr` or lower and no larger than `maxSize`, whose hit points are its
 * own or `minimumHitPoints` at the character's level in the feature's class, whichever is higher.
 */
const beastCompanionSchema = z.strictObject({
  feature: featureKeySchema,
  maxCr: z.number().min(0),
  maxSize: z.enum(SIZES),
  minimumHitPoints: derivedSchema(z.int()),
});

/**
 * A held feature's trade between its class's pool keyed `pool` and spell slots: `costs` from
 * the pool for one expended slot, the first a level 1 slot's, and no slot above the last at the
 * character's level; `refund` lets a slot be expended for as many uses as its level.
 */
const featureConversionSchema = z.strictObject({
  feature: contentRefSchema,
  class: contentRefSchema,
  pool: z.string().min(1),
  costs: z.array(z.int().min(1)).max(9),
  refund: z.boolean(),
});

/**
 * A held feature's recovery of expended spell slots: `budget` is the most combined slot level
 * one use recovers, and no slot above `maxLevel`.
 */
const slotRecoverySchema = z.strictObject({
  feature: contentRefSchema,
  budget: z.int().min(1),
  maxLevel: z.int().min(1).max(9),
});

/**
 * What a use of a held feature regains: the class pool `pool` (`class`'s, or for a feature with
 * no class, the first class's with that key), the pact slots, or the main uses of itself or of the
 * feature `of` names, `count` of them or, absent, all. `on` regains them without a use, as rolling
 * initiative finds none left. `usesKey` is the feature's own uses' entry in the state's
 * `featureUses`, which tells apart two features of one name and source.
 */
const regainSchema = z.strictObject({
  feature: contentRefSchema,
  usesKey: z.string().min(1),
  class: contentRefSchema.optional(),
  target: z.enum(["pool", "pactSlots", "uses"]),
  pool: z.string().min(1).optional(),
  count: z.int().min(1).optional(),
  of: z.string().min(1).optional(),
  on: z.literal("initiative").optional(),
});

/**
 * What restoring a spent use of a held feature spends beside it: `spends` from the pool of
 * `class`, or for a feature with no class, the first class's with that key. `usesKey` is the
 * restored uses' entry in the state's `featureUses`, which tells apart two features of one name
 * and source.
 */
const refreshSchema = z.strictObject({
  feature: contentRefSchema,
  usesKey: z.string().min(1),
  class: contentRefSchema.optional(),
  spends: usesRefreshSchema,
});

/**
 * The uses a held feature counts, computed from the character where the content build reads no
 * count from its text: `origin` is the features section's group it shows in, `level` is a class
 * or subclass feature's, null for a feat or trait, and `key` is its entry in the state's
 * `featureUses`. `short` uses return on either rest.
 */
const limitedUsesSchema = z.strictObject({
  feature: contentRefSchema,
  origin: z.enum(["class", "subclass", "race", "feat", "optionalFeature"]),
  level: z.int().min(1).max(20).nullable(),
  key: z.string().min(1),
  count: z.int().min(0),
  reset: z.enum(["short", "long", "manual"]),
  restoredBy: z.enum(USES_RESTORED_BY).optional(),
  part: z.enum(USES_PARTS).optional(),
});

const attackSchema = z.strictObject({
  extraDamage: extraDamageSchema,
  featureDamage: z.array(featureDamageSchema),
  entry: z.int().min(0),
  ability: z.enum(["str", "dex"]),
  attackBonus: derivedSchema(z.int()),
  /** The lowest d20 result that scores a critical hit: 20, or lower while an item or a feature says so. */
  critThreshold: derivedSchema(z.int().min(2).max(20)),
  damage: z
    .strictObject({
      dice: z.string().min(1),
      type: z.string().min(1).nullable(),
      modifier: derivedSchema(z.int()),
      /** How a held feature cheats the damage dice that roll low, absent where none does. */
      lowDice: z
        .strictObject({
          source: z.string().min(1),
          atMost: z.int().min(1),
          as: z.int().optional(),
        })
        .optional(),
      /** Weapon dice a held feature adds to a critical hit, rolled once; absent where none does. */
      criticalDice: z.strictObject({ source: z.string().min(1), dice: z.int().min(1) }).optional(),
    })
    .nullable(),
  /** The trades held features offer on this attack, in the order the features are held. */
  options: z.array(attackOptionSchema),
  grip: z.strictObject({ held: z.enum(GRIPS), twoHandedBlocked: z.boolean() }).nullable(),
  /** The mastery properties the character may use with this weapon: empty unless its kind is among the chosen. */
  mastery: z.array(contentRefSchema),
  /** Graze's damage on a miss: the attack's ability modifier. Null without Graze or where that is not positive. */
  graze: z.int().min(1).nullable(),
  /** The Constitution save Topple sets: 8, the attack's ability modifier and proficiency. Null without Topple. */
  toppleDc: derivedSchema(z.int()).nullable(),
  /** The damage modifier of Cleave's second attack, which leaves out a positive ability modifier. Null without Cleave or on a ranged weapon. */
  cleaveModifier: derivedSchema(z.int()).nullable(),
  /** Feet, null for a weapon that states no range. */
  range: z.strictObject({ normal: z.int().min(0), long: z.int().min(0) }).nullable(),
  /** The ammunition a weapon fires, as the lowercase uid it names, and the carried loose one-piece stacks of it, each by inventory index with its quantity. Null for a weapon that fires none. */
  ammunition: z
    .strictObject({
      type: z.string().min(1),
      stacks: z.array(z.strictObject({ entry: z.int().min(0), quantity: z.int().min(1) })),
    })
    .nullable(),
  /** A firearm's shots between reloads, null for any other weapon. */
  reload: z.int().min(1).nullable(),
});

/**
 * What the sheet computes, each beside the value a user typed over it. Assembled on
 * read rather than stored: `computed` comes from the definition and the catalog rows it
 * names, `manual` from the definition's `overrides`.
 */
export const characterDerivedSchema = z.strictObject({
  /**
   * Base, increases and each worn item's effect as its own term; every number below reads
   * the computed score, so a manual override shows on the tile and moves nothing else.
   */
  abilityScores: z.record(abilitySchema, derivedSchema(z.int())),
  abilityModifiers: z.record(abilitySchema, derivedSchema(z.int())),
  /**
   * What a raw ability check or a tool check adds: the modifier, read after its override, and
   * 2024 exhaustion's penalty. The modifier itself stays unpenalised for hit dice and the card.
   */
  abilityChecks: z.record(abilitySchema, derivedSchema(z.int())),
  hitPointMaximum: derivedSchema(z.int().min(1)),
  /** The held feature that keeps the hit point maximum from being reduced, null where none does. */
  hitPointMaximumKeptBy: z.string().min(1).nullable(),
  /**
   * Grouped by die size the way `hitDicePoolSchema` groups the pool a rest spends, in the
   * order each die was first taken. `total` is the pool's size; what remains is state.
   */
  hitDice: z.array(
    z.strictObject({ die: z.literal(HIT_DICE), total: derivedSchema(z.int().min(1)) }),
  ),
  /**
   * The race's size, in the vocabulary `carryingCapacity` reads, so the two cannot
   * drift. A subrace never states one — all 98 upstream rows leave it to the race — so
   * only a race change or the definition's `size` pick moves it.
   */
  size: derivedSchema(z.enum(SIZES)),
  /**
   * The race's speeds, one field rather than one per mode because a subrace that states
   * a speed replaces the set outright rather than adding to it — a Wood Elf walks 35
   * feet, not the Elf's 30 and 5 more.
   */
  speed: derivedSchema(speedSchema),
  proficiencyBonus: derivedSchema(z.int().min(2)),
  /** Every ability, since an unproficient save is still a number the sheet shows. */
  savingThrows: z.record(abilitySchema, derivedSchema(z.int())),
  /** The Constitution save plus what an equipped item adds to concentration saves; null while no item adds any. */
  concentrationSave: derivedSchema(z.int()).nullable(),
  /** What equipped items add to a spell's damage, one term per item; null while none adds any. */
  spellDamageBonus: derivedSchema(z.int()).nullable(),
  /** What held features add to a spell's damage or healing roll, in the order the features are held. */
  spellModifiers: z.array(spellModifierSchema),
  /**
   * One entry per catalog skill row the caller hands in — every skill of the
   * character's edition, proficient or not, so the sheet has a full list to render
   * rather than only the ones a player picked.
   */
  skills: z.array(
    z.strictObject({
      ref: contentRefSchema,
      /** Null for a homebrew skill whose base is a flat value rather than an ability. */
      ability: abilitySchema.nullable(),
      modifier: derivedSchema(z.int()),
      passive: derivedSchema(z.int()),
    }),
  ),
  armorClass: derivedSchema(z.int()),
  initiative: derivedSchema(z.int()),
  /**
   * One entry per class that casts, since a multiclassed caster sets a different DC
   * and attack bonus per class rather than one figure for the whole character. Empty
   * for a character with no caster class.
   */
  spellcasting: z.array(
    z.strictObject({
      class: entryRefSchema,
      ability: abilitySchema,
      saveDc: derivedSchema(z.int()),
      attackBonus: derivedSchema(z.int()),
      /** How many spells the class may prepare, absent for a class that knows its spells instead. */
      preparedSpells: derivedSchema(z.int().min(0)).optional(),
    }),
  ),
  /** Slots by slot level, lowest first, omitting a level with none. */
  spellSlots: z.array(
    z.strictObject({ level: z.int().min(1).max(9), total: derivedSchema(z.int().min(1)) }),
  ),
  /** Pact magic's slots, all one level and recharged on a short rest, kept apart from `spellSlots`. */
  pactSlots: z
    .strictObject({ level: z.int().min(1).max(9), total: derivedSchema(z.int().min(1)) })
    .nullable(),
  /**
   * Each pool of uses a class table prints at the character's level in that class, by class
   * in the order it was taken. `key` is the table's `resource_key`; `maximum` is null where
   * the table prints `Unlimited`. What is spent is state. `die` is the size of each die a
   * pool of dice holds, such as Superiority Dice. `resets` is present only on a
   * homebrew class's pool, whose key is free text: the rest that restores it, or null where
   * the class sets none, so no catalog rule applies to it.
   */
  classResources: z.array(
    z.strictObject({
      class: entryRefSchema,
      key: z.string().min(1),
      maximum: derivedSchema(z.int().min(1)).nullable(),
      die: dieSizeSchema.optional(),
      resets: z.enum(["short", "long"]).nullable().optional(),
    }),
  ),
  /** Pounds, from the Strength score and `size`. */
  carryingCapacity: derivedSchema(z.number().min(0)),
  /**
   * `carriedWeight`'s pounds. A plain number rather than a `Derived`, because the
   * inventory it sums is where a player changes it.
   */
  carriedWeight: z.number().min(0),
  /**
   * One per inventory entry that holds things, in inventory order, with the amount by which
   * its contents pass what it takes. `entry` is the index in the definition's `inventory`;
   * `unit` is `lb` or the lowercased `name|source` of a counted thing.
   */
  containers: z.array(
    z.strictObject({
      entry: z.int().min(0),
      name: z.string().min(1),
      overflow: z.array(z.strictObject({ excess: z.number().positive(), unit: z.string().min(1) })),
    }),
  ),
  /** Null where the table plays without the encumbrance variant. */
  encumbrance: z.enum(ENCUMBRANCE_TIERS).nullable(),
  attunementSlots: derivedSchema(z.int().min(0)),
  /** How many kinds of weapon the classes' Weapon Mastery features allow, one term per class; 0 on a 2014 character. */
  weaponMasteryLimit: derivedSchema(z.int().min(0)),
  /**
   * One per carried weapon, in inventory order. `entry` is the weapon's index in the
   * definition's `inventory`, since two entries may hold the same item. `grip` is null for
   * a weapon with one die; `twoHandedBlocked` is a versatile weapon equipped beside a
   * shield, held one-handed whatever grip the entry stores.
   */
  attacks: z.array(attackSchema),
  /** The bonus-action attack with a second equipped light melee weapon, whose damage leaves out a positive ability modifier; null while fewer than two are equipped. */
  offHandAttack: attackSchema
    .extend({
      /** Whether either light weapon of the pair has Nick, which makes this attack part of the Attack action. */
      nick: z.boolean(),
    })
    .nullable(),
  /** The attack every character can make, with no weapon: Strength plus proficiency, and 1 plus Strength bludgeoning. */
  unarmedStrike: z.strictObject({
    extraDamage: extraDamageSchema,
    featureDamage: z.array(featureDamageSchema),
    attackBonus: derivedSchema(z.int()),
    critThreshold: derivedSchema(z.int().min(2).max(20)),
    damage: z.strictObject({
      dice: z.string().min(1),
      type: z.string().min(1),
      modifier: derivedSchema(z.int()),
    }),
    /** The trades held features offer on the unarmed strike, in the order the features are held. */
    options: z.array(attackOptionSchema),
  }),
  /**
   * Resistances, immunities and vulnerabilities from the race, then from each feat, then from each equipped item, attuned where it must be, then a rage's while the play state holds one.
   *
   * The sheet offers no override for this or the three lists below: each names the race,
   * feat or item behind an entry, and a typed-over list would name none and stop following the equipment.
   */
  defenses: derivedSchema(defensesSchema),
  /**
   * Senses from the race, then each feat, then each equipped item, attuned where it must be,
   * in the order `SENSES` lists them. Where two sources grant a sense the longer range stands and
   * both are named. Like `defenses`, it offers no override: a typed-over list would name no source.
   */
  senses: derivedSchema(z.array(senseSchema)),
  /** Which equipped items grant a proficiency or a language, attuned where they must be. */
  itemGrants: derivedSchema(itemGrantsSchema),
  featGrants: derivedSchema(featGrantsSchema),
  /**
   * The advantage and disadvantage equipped items grant, attuned where they must be, in
   * inventory order, then what armor worn without proficiency costs, then heavy
   * encumbrance's under the variant, then each held feature's, a raging one's only during a
   * rage. Nothing here cancels a pair: the table decides whether a condition holds.
   */
  rollEffects: derivedSchema(z.array(rollEffectSchema)),
  /** The conditional bonuses held features give, in the order the features are held. */
  rollOptions: derivedSchema(z.array(rollOptionSchema)),
  /** What a use of each held feature restores, in the order the features are held. */
  featureRestores: z.array(featureRestoreSchema),
  /** The least a spent hit die regains under the held features, 0 where none sets one. */
  hitDieFloor: z.int().min(0),
  /** What each held feature adds to a hit die spend that states its condition, in the order the features are held. */
  hitDieConditions: z.array(hitDieConditionSchema),
  /** The save DC each held feature sets, in the order the features are held. */
  featureDcs: z.array(featureDcSchema),
  /** The creature each held feature grants, in the order the features are held. */
  companions: z.array(companionSchema),
  /** The beast each held feature lets the player pick, in the order the features are held. */
  beastCompanions: z.array(beastCompanionSchema),
  /** The pool and slot trades held features make, in the order the features are held. */
  featureConversions: z.array(featureConversionSchema),
  /** The slot recoveries held features make, in the order the features are held. */
  slotRecoveries: z.array(slotRecoverySchema),
  /** The pool, pact slot and use regains held features make, in the order the features are held. */
  regains: z.array(regainSchema),
  /** The spends that restore a spent use of a held feature, in the order the features are held. */
  refreshes: z.array(refreshSchema),
  /**
   * What held features change about a turn. `attacks`: the attacks the Attack action allows;
   * `pactAttacks`: the count with the pact weapon where it is higher, else null;
   * `conditionalAttacks`: the higher counts a feature allows under its condition; `addsAction`:
   * the features whose use adds an action to the turn; `grantedActions`: the extra action a
   * feature grants every turn, as Haste does, with the only actions it allows, or null where any
   * will do; `bonusActions`: each standard action a
   * feature lets the character take as a bonus action, with the features that do.
   */
  turn: z.strictObject({
    attacks: z.int().min(1),
    pactAttacks: z.int().min(2).nullable(),
    conditionalAttacks: z.array(
      z.strictObject({
        feature: z.string().min(1),
        attacks: z.int().min(2),
        option: z.string().min(1),
      }),
    ),
    addsAction: z.array(contentRefSchema),
    grantedActions: z.array(
      z.strictObject({
        feature: z.string().min(1),
        only: z.array(z.string().min(1)).min(1).nullable(),
      }),
    ),
    bonusActions: z.array(z.strictObject({ action: z.string().min(1), features: grantorsSchema })),
  }),
  /** The uses each held feature counts, in the order the features are held. */
  limitedUses: z.array(limitedUsesSchema),
  /**
   * The held features whose effect the player starts and ends from the feature's card: what
   * ends each early, and why it cannot start now, null where it can.
   */
  startableFeatures: z.array(
    contentRefSchema.extend({
      /** The uses key its effect is held by too, set where another held feature shares its name. */
      key: z.string().min(1).optional(),
      endsOn: z.array(effectEndSchema),
      rounds: z.int().min(1).optional(),
      lasts: z.literal("long").optional(),
      blockedBy: z.string().min(1).nullable(),
    }),
  ),
  /** The held catalog features whose recorded mechanics a homebrew effect replaces, in the order the features are held. */
  homebrewEffects: z.array(contentRefSchema),
  /** The held homebrew features whose recorded mechanics have the player pick spells, in the order the features are held. */
  homebrewSpellPicks: z.array(
    z.strictObject({
      origin: z.enum(["class", "subclass", "race", "feat", "optionalFeature"]),
      feature: z.union([featureKeySchema, contentRefSchema]),
      picks: z.array(spellPickSchema).min(1),
    }),
  ),
  /**
   * One per inventory entry holding a weapon or armor the character lacks proficiency
   * with, equipped or not, in inventory order. `entry` is the index in the definition's
   * `inventory`; `requires` names the proficiency that would cover it, such as
   * `Martial weapons` or `Shields`.
   */
  unproficientItems: z.array(
    z.strictObject({ entry: z.int().min(0), requires: z.string().min(1) }),
  ),
  /**
   * One per inventory entry whose item lets the wearer pick which scores it raises, such as
   * the Deck of Many Things, and whose picks are not all made. The item grants nothing until
   * they are. `entry` indexes the definition's `inventory`; `count` is the total to pick from `from`.
   */
  pendingAbilityPicks: z.array(
    z.strictObject({
      entry: z.int().min(0),
      from: z.array(abilitySchema).min(1),
      count: z.int().min(1),
    }),
  ),
  /** The equipped armor, by name, the character lacks proficiency with: each stops them casting spells. A 2014 shield counts; a 2024 one does not. */
  castingBlockedBy: z.array(z.string().min(1)),
  /** Whether equipped armor is of the heavy category, which a rage cannot be entered or held in. */
  heavyArmorWorn: z.boolean(),
  /**
   * The beasts a held Wild Shape allows: the highest challenge rating, and whether one may swim
   * or fly; null where none is held. A 2024 one adds how many forms the druid knows and the
   * temporary hit points a shape grants.
   */
  wildShape: z
    .strictObject({
      maxCr: z.number().min(0),
      swim: z.boolean(),
      fly: z.boolean(),
      known: z.int().min(0).optional(),
      temporary: z.int().min(0).optional(),
    })
    .nullable(),
  /** The edition of the held Beast Spells, which lets a Wild Shaped druid cast; null where none is held. */
  beastSpells: editionSchema.nullable(),
});

export type CharacterDerived = z.infer<typeof characterDerivedSchema>;
export type Speed = z.infer<typeof speedSchema>;
export type RollEffectEntry = z.infer<typeof rollEffectSchema>;
export type RollOption = z.infer<typeof rollOptionSchema>;
export type Defenses = z.infer<typeof defensesSchema>;
export type FeatGrants = z.infer<typeof featGrantsSchema>;
