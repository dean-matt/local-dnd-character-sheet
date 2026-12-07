import type { Edition } from "@dnd/rules";
import { z } from "zod";

/**
 * The rules this table plays differently. Every option names a rule the sheet computes,
 * so what the sheet implements bounds the vocabulary rather than what 5e prints:
 * flanking earns an option the day something computes it, and a rule nothing computes is
 * a note the table writes.
 *
 * An option carries whatever type its rule needs rather than a flag. Encumbrance is on
 * or off, but a fixed hit point maximum per level is a number, and a critical that
 * maxes dice rather than rolling them twice is a mode.
 */
const houseRulesObject = z
  .strictObject({
    /**
     * The 2014 encumbrance variant applies. It is a variant the table opts into and the
     * 2024 ruleset drops entirely, so absent, weight costs a creature no speed and
     * carrying capacity alone limits what it holds.
     */
    encumbrance: z.boolean().optional(),
    /**
     * Tasha's optional class features apply: the class and subclass feature rows the
     * catalog flags `isClassFeatureVariant`, such as `Martial Versatility` (TCE) on the
     * `Fighter` (PHB). Upstream prints them as a variant the table opts into, so absent,
     * a class grants only its own table's features. All or nothing, where a table picks
     * them one at a time and some replace a printed feature — `Deft Explorer` (TCE) for
     * `Natural Explorer` (PHB) — so turning it on lists both. The way out is a per-feature
     * pick on the definition.
     */
    optionalClassFeatures: z.boolean().optional(),
    /**
     * Tasha's custom origin applies: a classic race's increases keep their amounts, and
     * the player places each on any ability. Absent, an increase goes where the race
     * prints it. A 2024 race grants none, so the option changes nothing there.
     */
    customOrigin: z.boolean().optional(),
    /**
     * A 2024 character who would gain the same skill from two sources picks any other
     * skill in its place, as the 2014 rules give. The 2024 rules print no such
     * replacement, so absent, the second source earns nothing there. A classic
     * character earns it either way.
     */
    duplicateSkillReplacement: z.boolean().optional(),
    /**
     * A 2024 character who would gain the same tool from two sources picks any other tool
     * in its place, as the 2014 rules give. Absent, the second source earns nothing there,
     * and a classic character earns it either way, as for skills.
     */
    duplicateToolReplacement: z.boolean().optional(),
    /**
     * A classic character may take a feat in place of an Ability Score Improvement. The
     * 2014 rules print feats as an option the table opts into, so absent, a classic
     * improvement raises scores. The 2024 rules offer feats either way.
     */
    feats: z.boolean().optional(),
    /**
     * The sheet refuses to equip a weapon or armor the character lacks proficiency with.
     * The rules let anyone wield or wear anything and charge penalties instead, so absent,
     * the equip goes through and the sheet marks what it costs.
     */
    requireEquipProficiency: z.boolean().optional(),
    /**
     * Massive damage never kills outright: a hit whose damage past 0 hit points equals or
     * exceeds the maximum drops the character to 0, and one taken at 0 costs death saves, as
     * smaller hits do. Absent, either kills, as both rulesets print. `takeDamage` takes it as
     * `instantDeath`, inverted.
     */
    noInstantDeath: z.boolean().optional(),
    /**
     * A classic long rest returns every spent hit die, as a 2024 one does. Absent, it returns
     * up to half the character's total, rounded down and at least 1. `rest` takes it as
     * `everyHitDie`.
     */
    everyHitDieOnLongRest: z.boolean().optional(),
    /**
     * Material components are waived: the Cast dialog no longer names a consumed, costly
     * one, and Beast Spells keeps no spell from a Wild Shape for one. Absent, both do, as
     * both rulesets print.
     */
    waiveMaterialComponents: z.boolean().optional(),
    /**
     * A classic character's exhaustion costs what the 2024 rules print: 2 off every d20 Test
     * and 5 feet of speed per level, with no disadvantage, halving or zeroed speed and no
     * halved hit point maximum. Absent, the 2014 table, as printed. A 2024 character takes its
     * own table either way.
     */
    exhaustionAs2024: z.boolean().optional(),
    /**
     * What a critical hit does to the damage dice: `double` rolls them twice, as both rulesets
     * print, and `maximum` counts one set at its highest face and rolls the other. The
     * modifier is added once either way. Absent, `double`.
     */
    criticalHit: z.enum(["double", "maximum"]).optional(),
    /**
     * Flanking on a melee attack roll, which neither ruleset's core rules print: `advantage`
     * gives the roll advantage and `bonus` adds 2 to it. Absent, `none`, and the sheet
     * offers no flanking.
     */
    flanking: z.enum(["none", "advantage", "bonus"]).optional(),
    /**
     * A natural 20 on an ability check or saving throw succeeds and a natural 1 fails, whatever
     * the total. Absent, the total decides, as both rulesets print. A death save and an attack
     * roll keep their own rules.
     */
    naturalExtremes: z.boolean().optional(),
    /**
     * A long rest restores no hit points, as the DMG's slow natural healing variant has it:
     * the character spends hit dice to heal, as on a short rest. Absent, a long rest restores
     * every hit point, as both rulesets print. `rest` takes it as `slowHealing`.
     */
    slowNaturalHealing: z.boolean().optional(),
    /**
     * A feature that counts its uses by a modifier and prints no minimum, such as Divine Sense
     * (PHB), counts at least 1, as the features printing "a minimum of once" do. Absent, it
     * counts as printed, so a low modifier leaves no use.
     */
    minimumOneUse: z.boolean().optional(),
    /**
     * A healing potion the character drinks restores its maximum, such as 10 for a Potion of
     * Healing, rather than rolling its dice. Absent, the amount is rolled, as printed.
     */
    maximumPotionHealing: z.boolean().optional(),
    /**
     * Drinking a potion takes a bonus action, which the Turn Economy marks. Absent, it takes an
     * action, as the 2014 rules print; the 2024 rules print the bonus action, so edition one
     * has nothing to bend.
     */
    potionBonusAction: z.boolean().optional(),
    /**
     * The extra action Haste grants can be any action. Absent, it is limited to Attack (one
     * weapon attack only), Dash, Disengage, Hide or Use an Object, as printed.
     */
    hasteAnyAction: z.boolean().optional(),
  })
  .prefault({});

/**
 * The object is strict, so a definition saved while a since-removed option existed would stop
 * parsing; the retired key is dropped before the parse rather than rejected.
 */
export const houseRulesSchema = z.preprocess((rules) => {
  if (typeof rules !== "object" || rules === null) return rules;
  const { constitutionItemHitPointsPerLevel: _retired, ...kept } = rules as Record<string, unknown>;
  return kept;
}, houseRulesObject);

export type HouseRules = z.infer<typeof houseRulesSchema>;

export type HouseRule = keyof HouseRules;

/**
 * What an option the table has not set means. `Required` is what closes the vocabulary:
 * an option added above fails to compile until it names its printed value.
 */
export const PRINTED_RULE: Required<HouseRules> = {
  encumbrance: false,
  optionalClassFeatures: false,
  customOrigin: false,
  duplicateSkillReplacement: false,
  duplicateToolReplacement: false,
  feats: false,
  requireEquipProficiency: false,
  noInstantDeath: false,
  everyHitDieOnLongRest: false,
  waiveMaterialComponents: false,
  exhaustionAs2024: false,
  criticalHit: "double",
  flanking: "none",
  naturalExtremes: false,
  slowNaturalHealing: false,
  minimumOneUse: false,
  maximumPotionHealing: false,
  potionBonusAction: false,
  hasteAnyAction: false,
};

/**
 * A new character with the options this table plays by default written in, so an absent
 * option keeps meaning the rule as printed. Every classic character's long rest returns every
 * hit die; one sent with the option set keeps it.
 */
export function withTableHouseRules<
  Definition extends { edition: Edition; houseRules: HouseRules },
>(definition: Definition): Definition {
  if (definition.edition !== "classic") return definition;
  const { everyHitDieOnLongRest = true } = definition.houseRules;
  return { ...definition, houseRules: { ...definition.houseRules, everyHitDieOnLongRest } };
}
