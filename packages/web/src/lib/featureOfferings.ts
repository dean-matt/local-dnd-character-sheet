import type { ClassGrants, SheetFeature } from "@dnd/catalog";
import {
  type Ability,
  type ContentRef,
  type FeatureKey,
  featureKey,
  featurePickOffers,
  type HouseRules,
  type Mechanic,
} from "@dnd/character";

/** A feature that offers a choice of the features beside it, and every option it offers. */
export type FeatureOffering = { feature: FeatureKey; options: ContentRef[] };

/** The class, or the class and subclass, a feature belongs to. */
export type Owner = Omit<FeatureKey, "name" | "source" | "level">;

/**
 * Each of `features` that offers a choice, keyed under `owner`, the class or subclass that
 * grants them, with the options that name it at its own level.
 */
export function featureOfferings(
  features: readonly ClassGrants["features"][number][],
  owner: Owner,
): FeatureOffering[] {
  return features
    .filter((offer) => offer.choose !== undefined)
    .map((offer) => ({
      feature: { ...owner, name: offer.name, source: offer.source, level: offer.level },
      options: features
        .filter(({ level, offeredBy }) => level === offer.level && offeredBy?.name === offer.name)
        .filter(({ offeredBy }) => offeredBy?.source === offer.source)
        .map(({ name, source }) => ({ name, source })),
    }));
}

/** A feature that asks the player for a proficiency, a language or a tool, and what it asks. */
export type FeaturePicking = {
  feature: FeatureKey;
  offers: NonNullable<SheetFeature["picks"]>["offers"];
};

/**
 * Each of `features` that records picks, keyed under `owner`, the class or subclass that grants
 * them, sized for class level `at.level` and left out where `at.houseRules` leave the feature
 * out. `savingThrows` are those the character holds, which a pick offered only to the
 * proficient reads; left out, every such pick is offered.
 */
export function featurePickings(
  features: readonly ClassGrants["features"][number][],
  owner: Owner,
  at: { level: number; houseRules: HouseRules | undefined },
  effects?: ReadonlyMap<string, readonly Mechanic[]>,
  savingThrows?: readonly Ability[],
): FeaturePicking[] {
  return features.flatMap(({ name, source, level }) => {
    const feature = { ...owner, name, source, level };
    const offers = featurePickOffers(feature, effects, savingThrows, at);
    return offers.length > 0 ? [{ feature, offers }] : [];
  });
}

const pickCount = (picking: FeaturePicking | undefined) =>
  picking?.offers.reduce((sum, offer) => sum + offer.count, 0) ?? 0;

/**
 * The pickings a level-up to class level `at.level` asks for: each feature gained from class
 * level `from` through it, and each earlier one whose picks grow at it, as a kensei weapon does.
 */
export function levelUpPickings(
  features: readonly ClassGrants["features"][number][],
  owner: Owner,
  from: number,
  at: { level: number; houseRules: HouseRules | undefined },
  effects?: ReadonlyMap<string, readonly Mechanic[]>,
  savingThrows?: readonly Ability[],
): FeaturePicking[] {
  const pickingsAt = (level: number) =>
    featurePickings(features, owner, { ...at, level }, effects, savingThrows);
  const before = new Map(pickingsAt(at.level - 1).map((each) => [featureKey(each.feature), each]));
  return pickingsAt(at.level).filter(
    (picking) =>
      (picking.feature.level >= from && picking.feature.level <= at.level) ||
      pickCount(picking) > pickCount(before.get(featureKey(picking.feature))),
  );
}
