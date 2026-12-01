export type { AdvantageMode, AdvantageRoll } from "./advantage.ts";
export { ADVANTAGE_MODES, ADVANTAGE_ROLLS } from "./advantage.ts";
export { armorClass } from "./armorclass.ts";
export { attunementSlots } from "./attunement.ts";
export type { Size } from "./carrying.ts";
export {
  carryingCapacity,
  ENCUMBRANCE_TIERS,
  encumbranceAt,
  encumbranceThresholds,
  POUNDS_PER_COIN,
  pushDragLiftCapacity,
  SIZES,
} from "./carrying.ts";
export { challengeRatingValue, creatureProficiencyBonus } from "./challenge.ts";
export type { ProficiencyLevel } from "./core.ts";
export {
  ABILITIES,
  ABILITY_LABEL,
  abilityModifier,
  abilityModifierBreakdown,
  experienceThreshold,
  halfProficiency,
  IMPROVEMENT_CAP,
  PROFICIENCY_LEVELS,
  passiveScore,
  proficiencyAt,
  proficiencyBonus,
  proficiencyBonusBreakdown,
  proficiencyContribution,
} from "./core.ts";
export type { DamageDefense } from "./damage.ts";
export { adjustedDamage, heal, takeDamage } from "./damage.ts";
export { damageAtZeroHitPoints, deathSave, REQUIRED as REQUIRED_DEATH_SAVES } from "./death.ts";
export type { Edition } from "./edition.ts";
export { EDITIONS } from "./edition.ts";
export { exhaustionEffects } from "./exhaustion.ts";
export type { HitDie, HitPointLevel } from "./hitpoints.ts";
export {
  averageHitPoints,
  HIT_DICE,
  hitDiceRecovered,
  hitDieHealing,
  hitPointSource,
  maxHitPoints,
} from "./hitpoints.ts";
export type { MagicItemValue } from "./itemvalue.ts";
export { magicItemValue, spellScrollValue } from "./itemvalue.ts";
export type { ResetTrigger } from "./rest.ts";
export {
  benefitsFromLongRest,
  hitDicePick,
  RESET_TRIGGERS,
  resets,
  resetsOn,
  rest,
} from "./rest.ts";
export type { Sense } from "./senses.ts";
export { SENSES } from "./senses.ts";
export { reducedSpeed, unarmoredMovementBonus } from "./speed.ts";
export type {
  CasterClassLevel,
  CasterProgression,
  PreparationRule,
  SpellSlotTotal,
} from "./spellcasting.ts";
export {
  CASTER_PROGRESSIONS,
  concentrationSaveDc,
  multiclassCasterLevel,
  multiclassSlots,
  preparedSpellCount,
  spellAttackBonus,
  spellSaveDc,
} from "./spellcasting.ts";
export { summonHitPoints } from "./summon.ts";
export type { Breakdown, Term } from "./term.ts";
export { breakdown } from "./term.ts";
export type { Weapon } from "./weapon.ts";
export {
  GRIPS,
  isFinesse,
  isHeavy,
  isLight,
  isThrown,
  isTwoHanded,
  weaponAttack,
} from "./weapon.ts";
export type { BeastShapeLimits } from "./wildShape.ts";
export { beastShapeAllowed, beastShapeLimits, wildShapeDamage } from "./wildShape.ts";
