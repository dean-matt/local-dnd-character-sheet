import {
  type Ability,
  type CharacterDefinition,
  featureKey,
  type HouseRules,
  type Mechanic,
} from "@dnd/character";
import { pickSlots } from "../../../lib/featPicks.ts";
import { takenOption } from "../../../lib/featureChoices.ts";
import {
  type FeatureOffering,
  type FeaturePicking,
  featureOfferings,
  featurePickings,
} from "../../../lib/featureOfferings.ts";
import type { OwnedFeatures } from "./featureMover.ts";

type Choices = CharacterDefinition["featureChoices"];

/** The choices the new rows' features ask for: an option to take, or proficiencies to pick. */
export type FeatureAsks = { offerings: FeatureOffering[]; pickings: FeaturePicking[] };

export const featureAsks = (
  owned: readonly OwnedFeatures[],
  houseRules: HouseRules | undefined,
  effects?: ReadonlyMap<string, readonly Mechanic[]>,
  savingThrows?: readonly Ability[],
): FeatureAsks => ({
  offerings: owned.flatMap(({ owner, grants }) => featureOfferings(grants.features, owner)),
  pickings: owned.flatMap(({ owner, grants }) =>
    featurePickings(
      grants.features,
      owner,
      { level: grants.level, houseRules },
      effects,
      savingThrows,
    ),
  ),
});

const stored = (choices: Choices, key: string) =>
  choices.find((choice) => featureKey(choice.feature) === key);

/** Whether `choices` holds an option `offering` offers. */
export const offeringMade = (choices: Choices, offering: FeatureOffering) =>
  takenOption(choices, offering.feature, offering.options) !== undefined;

/** Whether `choices` fills every slot `picking` asks for. */
export const pickingMade = (choices: Choices, picking: FeaturePicking) =>
  pickSlots(picking.offers, stored(choices, featureKey(picking.feature))?.picks)
    .flat()
    .every((pick) => pick !== undefined);

/**
 * `choices` with each of `decided` that answers one of `asks` in place of what it holds for
 * that feature. A decision for a feature no longer asked about, as one under a class the
 * player since replaced, is left out.
 */
export function withFeatureDecisions(
  choices: Choices,
  decided: Choices,
  asks: FeatureAsks,
): Choices {
  const asked = new Set(
    [...asks.offerings, ...asks.pickings].map(({ feature }) => featureKey(feature)),
  );
  const answers = decided.filter(({ feature }) => asked.has(featureKey(feature)));
  const answered = new Set(answers.map(({ feature }) => featureKey(feature)));
  return [...choices.filter(({ feature }) => !answered.has(featureKey(feature))), ...answers];
}

/** How many of `asks` `choices` leaves unmade. */
export const unmade = (choices: Choices, asks: FeatureAsks) =>
  asks.offerings.filter((offering) => !offeringMade(choices, offering)).length +
  asks.pickings.filter((picking) => !pickingMade(choices, picking)).length;

/**
 * `decided` with what `change` makes of `feature`'s choice in `merged`, the choices the
 * definition holds with `decided` laid over them, so a change starts from the picks it holds.
 */
export function withDecision(
  decided: Choices,
  merged: Choices,
  feature: FeatureOffering["feature"],
  change: (choices: Choices) => Choices,
): Choices {
  const key = featureKey(feature);
  const next = stored(change(merged), key);
  const rest = decided.filter((choice) => featureKey(choice.feature) !== key);
  return next ? [...rest, next] : rest;
}
