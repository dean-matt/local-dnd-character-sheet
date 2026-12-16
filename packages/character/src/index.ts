/**
 * The shape of a character, split the way the database is split.
 *
 *   CharacterDefinition   who the character is — stored in `characters.definition`
 *   CharacterState        what is true right now — stored in `character_state.state`
 *   Derived<T>            what the sheet computes, plus the value a user typed
 *                         over it — the computed side is never overwritten
 *
 * Catalog content is referenced by `(name, source)` and never copied, so
 * rebuilding `content.db` updates every character. Homebrew is the exception:
 * nothing else owns it, so it is referenced by its row id.
 *
 * Every object in the package is strict. The sheet reads a definition or a state out of a
 * JSON column, edits it and writes the whole column back, so an open object drops a key
 * it does not name and the next save deletes that key from the database. Refusing the
 * row loses nothing and says so. The derived tree is assembled rather than stored, and
 * strict for the plainer reason: a key nothing named means the caller built it wrong.
 */
export {
  ABILITIES,
  ABILITY_LABEL,
  abilityModifier,
  averageHitPoints,
  benefitsFromLongRest,
  experienceThreshold,
  HIT_DICE,
  type HitDie,
  hitPointSource,
  IMPROVEMENT_CAP,
  maxHitPoints,
  preparedSpellCount,
  proficiencyAt,
  SENSES,
} from "@dnd/rules";
export {
  type AbilityGrant,
  abilityScore,
  abilityScoreBreakdown,
  pickedGrant,
} from "./abilityScore.ts";
export type {
  AmmunitionTrait,
  ArmorBurdenTrait,
  ArmorTrait,
  CasterTable,
  CharacterCatalog,
  ClassResourceCell,
  ContainerTrait,
  DefenseTrait,
  FeatGrantTrait,
  HomebrewFeature,
  HomebrewGranted,
  ItemAbilityTrait,
  ItemAdvantageTrait,
  ItemBonusTrait,
  ItemDefenseTrait,
  ItemSenseTrait,
  ItemSkillTrait,
  Preparation,
  SenseGrant,
  SkillTrait,
  WeaponTrait,
} from "./catalog.ts";
export {
  changePhrases,
  describeChange,
  describeStateChange,
  SECTION_LABEL,
  stateChangePhrases,
  UNDO_LOG_LIMIT,
  undoLogSchema,
} from "./changes.ts";
export {
  type CharacterDerived,
  characterDerivedSchema,
  type RollEffectEntry,
  type RollOption,
} from "./characterDerived.ts";
export {
  type CharacterFile,
  characterFileSchema,
  type LegacyCharacterFile,
  legacyCharacterFileSchema,
} from "./characterFile.ts";
export {
  classResourcePools,
  poolReset,
  resourceLabel,
  withClassResource,
} from "./classResources.ts";
export {
  concentrationCheck,
  concentrationEnded,
  concentrationLapsed,
  concentrationRounds,
  concentrationStarted,
} from "./concentration.ts";
export { proneMovement } from "./conditionSpeed.ts";
export { consumableEffect, maximumRoll } from "./consumableEffects.ts";
export {
  carriesCustomSkills,
  convertCustomSkills,
  type ExistingHomebrewSkill,
  type SkillConversion,
  type StoredCharacter,
} from "./convertCustomSkills.ts";
export {
  abilityScoresSchema,
  type CharacterDefinition,
  type CharacterRecord,
  characterDefinitionSchema,
  characterRecordSchema,
  flatSkillBonusSchema,
  MAX_HIT_POINT_GAIN,
  MAX_LEVEL,
  noteSectionSchema,
} from "./definition.ts";
export {
  deriveCharacter,
  hitPointMaximum,
  passiveSkill,
  proficiencyKey,
  savingThrowModifier,
  skillModifier,
} from "./derive.ts";
export { type Derived, derivedSchema } from "./derivedField.ts";
export {
  type Counterpart,
  changeEdition,
  type EditionChange,
  type EditionChoice,
  type EditionPick,
  type EditionPickType,
  editionPickKey,
  editionPicks,
  type FeatureMover,
} from "./editionChange.ts";
export {
  encounterEnded,
  encounterStarted,
  initiativeRestored,
  initiativeRolled,
  roundAdvanced,
} from "./encounter.ts";
export { allocatePicks, type FeatPick, grantedSkillLevels, heldSkillLevel } from "./featGrants.ts";
export {
  ACTION_TURN_MARK,
  ACTION_TYPES,
  type ActionType,
  FEATURE_COST_ENTRIES,
  type FeatureCost,
  featureActionType,
  featureCost,
  featureCostRecorded,
  featurePoolKey,
} from "./featureActions.ts";
export { featureDamageDice, offerSlots } from "./featureAttacks.ts";
export {
  type ConversionOption,
  conversionOptions,
  convertedState,
} from "./featureConversions.ts";
export { FEATURE_MECHANICS } from "./featureMechanicRecords.ts";
export {
  type HitDieCondition,
  HUMANOID_ENEMY,
  type Mechanic,
  mechanicListSchema,
  offersFor,
  type SpellPick,
  USES_PARTS,
  USES_RESTORED_BY,
} from "./featureMechanics.ts";
export { poolDiceLeft, poolDiceSpent, restoredState, restoreFor } from "./featureRestores.ts";
export { optionSpellChoice } from "./featureSpellModifiers.ts";
export {
  classFeatureGrantor,
  featureSpellPicks,
  type HomebrewSpellPicks,
  homebrewPickGrantor,
  orphanedPickGrantors,
  type PickNamer,
  pickGrantorsOf,
  picksFor,
  spellPickKey,
} from "./featureSpellPicks.ts";
export {
  featurePickOffers,
  featureSpellPickOffers,
  learnedSpells,
  raceSpellCasts,
  spellGrantRecord,
  tableCountedPicks,
} from "./heldFeatures.ts";
export {
  atHitPointMaximum,
  countedForm,
  damagedState,
  deathSaveRolledState,
  deathSaveStatus,
  type HitDieSpendTerms,
  healedState,
  hitDieSpendNotation,
  hitDieSpentState,
  holdsNonmagicalDefense,
  polymorphEndedState,
  polymorphedState,
} from "./hitPointChange.ts";
export {
  type HomebrewFeatureEffectInput,
  type HomebrewFeatureEffectRecord,
  homebrewFeatureEffectInputSchema,
  homebrewFeatureEffectRecordSchema,
} from "./homebrewFeatureEffect.ts";
export { type HouseRule, type HouseRules, withTableHouseRules } from "./houseRules.ts";
export {
  IMPROVEMENT_FEAT,
  type Improvement,
  improvementAt,
  improvementGrantor,
  type Raise,
  withImprovement,
  withoutImprovement,
} from "./improvements.ts";
export {
  ITEM_ACTIVATION_NAMES,
  ITEMS_WITH_EFFECTS,
  type ItemActivation,
  itemActivation,
  itemEffectRecorded,
  itemUsesKey,
} from "./itemActivations.ts";
export { itemActivated, itemWorn } from "./itemUse.ts";
export {
  classFeatureKeyOf,
  classFeatureUsesKey,
  classResourceKey,
  deityKey,
  entryKey,
  featureKey,
  featureUsesKey,
  itemKey,
  optionalFeaturePickKey,
  refKey,
  spellBlockKey,
} from "./keys.ts";
export { carriedWeight, encumberedSpeed } from "./load.ts";
export { isMastery } from "./mastery.ts";
export {
  hitPointMaximumUnder,
  maximumBeforeReduction,
  maximumReducedState,
} from "./maximumReduction.ts";
export { formHolding, mergedInto, withGearMerged } from "./mergedGear.ts";
export {
  effectDurations,
  effectEnded,
  effectRoundsLeft,
  effectRunning,
  effectStarted,
  effectsEndedBy,
  effectsGone,
  RAGE,
  VEX,
} from "./ongoingEffects.ts";
export {
  grantorKey,
  type OptionalFeatureEntitlement,
  type OptionalFeatureTally,
  optionalFeatureEntitlementsSchema,
  optionalFeatureTallies,
  spareEntitlement,
} from "./optionalFeatures.ts";
export { overrideKey } from "./overrides.ts";
export {
  type CharacterPage,
  type CharacterPageRecord,
  characterPageRecordSchema,
  characterPagesSchema,
  degradePageBlock,
  facetApplies,
  LIST_BLOCK_SOURCES,
  type ListBlockSource,
  type ListFilter,
  newPageSlug,
  type PageBlock,
  PRESET_PAGES,
  pageTitleSchema,
  SHEET_SECTIONS,
  type SheetSection,
  VALUE_BLOCK_FIELDS,
  type ValueBlockField,
} from "./pages.ts";
export { formAttacks, polymorphedDerived } from "./polymorphedDerived.ts";
export { isRaging, RAGES, rageBlockedBy, rageEnded, rageStarted } from "./rage.ts";
export {
  type CatalogKind,
  type CatalogReference,
  type CharacterReferences,
  catalogReferences,
  characterReferencesSchema,
} from "./references.ts";
export { refreshedState, refreshWords } from "./refresh.ts";
export {
  type Ability,
  type ContentRef,
  catalogRef,
  type DeityRef,
  type EntryRef,
  entryRefSchema,
  type FeatureKey,
} from "./refs.ts";
export { initiativeRegained, regainedState } from "./regain.ts";
export { derivedValue, houseRule } from "./resolve.ts";
export { longRestHitDicePick, type RestLength, restedState, sheetState } from "./rest.ts";
export {
  conditionFailures,
  conditionRollEffects,
  effectsOnRoll,
  netRollEffect,
} from "./rollEffects.ts";
export {
  type RollRecord,
  type RollType,
  rollLogEntrySchema,
  rollRecordSchema,
} from "./rollLog.ts";
export {
  recoverableSlots,
  recoveredState,
  type SlotRecoveryPick,
} from "./slotRecovery.ts";
export {
  flatAmount,
  type SpellBonus,
  type SpellCastOption,
  slotSpent,
  spellBeams,
  spellBonuses,
  spellCast,
  spellCastOptions,
  spellDamageDice,
  spellDamageRolls,
  spellHealingDice,
  spellReaches,
  spellRoll,
  spellTempHpDice,
  spellUses,
} from "./spellCast.ts";
export { spellEffect } from "./spellEffects.ts";
export {
  ONGOING_EFFECT_NAMES,
  ongoingEffectOf,
  SPELLS_WITH_ONGOING_EFFECTS,
  spellOngoingEffects,
} from "./spellOngoingEffects.ts";
export {
  BARDIC_INSPIRATION_DICE,
  type CharacterState,
  type CharacterStateRecord,
  type Concentration,
  characterStateRecordSchema,
  characterStateSchema,
  companionHitPoints,
  defaultCharacterState,
  featureUsesSpent,
  type HitPointMaximumReduction,
  hitDicePoolSchema,
  itemChargesSpent,
  modifierKey,
  resourceSchema,
  type SpentAmmunition,
  type Summon,
  spellSlotSchema,
  spentAmmunitionOf,
  summonName,
  type TemporaryModifier,
  TURN_MARKS,
  temporaryModifierSchema,
  withAmmunitionSpent,
  withCompanionHitPoints,
  withFeatureUse,
  withItemChargesSpent,
  withoutSummon,
  withSummon,
  withSummonHitPoints,
} from "./state.ts";
export {
  classLevelLabel,
  classLevels,
  classSummary,
  displayName,
  type HomebrewNames,
  raceSummary,
  totalLevel,
  withExperienceFloor,
} from "./summaries.ts";
export { hitPointsWithin } from "./temporaryModifiers.ts";
export {
  actionAdded,
  actionAddedBy,
  addedActionToggled,
  featuresUsed,
  grantedActionToggled,
  TURN_LABELS,
  turnMarkSpent,
  turnMarkToggled,
  turnReset,
  usedThisTurn,
} from "./turn.ts";
export { isWildShape } from "./wildShape.ts";
export { type FormComparison, wildShapedDerived } from "./wildShapedDerived.ts";
