import {
  type CharacterDerived,
  type CharacterState,
  type ContentRef,
  companionHitPoints,
  type FeatureKey,
  featureKey,
  withCompanionHitPoints,
} from "@dnd/character";

/**
 * How a feature's companion reads and writes its hit points: as damage keyed by the feature,
 * dropping damage any feature the character no longer holds took.
 */
export function featureHitPoints(
  derived: CharacterDerived,
  feature: FeatureKey,
  creature: ContentRef,
  maximum: number,
) {
  const companion = { key: featureKey(feature), creature };
  const keys = new Set(
    [...derived.companions, ...derived.beastCompanions].map((held) => featureKey(held.feature)),
  );
  return {
    name: creature.name,
    maximum,
    read: (state: CharacterState) => companionHitPoints(state, companion, maximum),
    write: (state: CharacterState, next: number) =>
      withCompanionHitPoints(state, keys, companion, next, maximum),
  };
}
