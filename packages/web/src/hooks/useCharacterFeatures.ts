import { type CharacterFeatures, characterFeaturesSchema } from "@dnd/catalog";
import type { CharacterDerived } from "@dnd/character";
import { useQuery } from "@tanstack/react-query";
import { apiGet } from "../lib/api.ts";
import { heldSource } from "../lib/heldSource.ts";
import { retryUnlessClientError } from "../lib/retryUnlessClientError.ts";
import { characterKey } from "./characterKeys.ts";

type Counted = CharacterDerived["limitedUses"][number];

/** The key of the feature that counts `uses`, without the part it names. */
const holderOf = ({ key, part }: Counted) => (part ? key.slice(0, -(part.length + 1)) : key);

/**
 * `counted` narrowed to the `index`th of `twins` features of one name, where as many features
 * of that name hold uses: a race's trait and its subrace's trait of the same name, listed and
 * held in the same order. Where the counts differ, every twin shows every use, since
 * nothing else tells which feature holds which.
 */
function twinsShare(counted: Counted[], twins: number, index: number): Counted[] {
  const holders = [...new Set(counted.map(holderOf))];
  if (twins < 2 || holders.length !== twins) return counted;
  return counted.filter((uses) => holderOf(uses) === holders[index]);
}

/**
 * Each feature's limited uses as `derived` counts them from the character, where it counts
 * any: a feature matches only in its own group, so a feat never lends its uses to a racial
 * trait of the same name, and a class or subclass feature only at the level it arrives at.
 */
function withLimitedUses(
  features: CharacterFeatures,
  derived: Pick<CharacterDerived, "limitedUses"> | undefined,
): CharacterFeatures {
  if (!derived?.limitedUses.length) return features;
  return {
    groups: features.groups.map((group) => ({
      ...group,
      features: group.features.map((feature, at) => {
        if (!feature.resolved) return feature;
        const same = (other: (typeof group.features)[number]) =>
          other.resolved &&
          other.name === feature.name &&
          heldSource(other) === heldSource(feature) &&
          other.level === feature.level;
        const counted = twinsShare(
          derived.limitedUses.filter(
            (uses) =>
              uses.origin === group.origin &&
              uses.feature.name === feature.name &&
              uses.feature.source === heldSource(feature) &&
              (uses.level === null || uses.level === feature.level),
          ),
          group.features.filter(same).length,
          group.features.slice(0, at).filter(same).length,
        );
        const [main, ...others] = counted.map(({ key, count, reset, restoredBy, part }) => ({
          key,
          count,
          reset,
          ...(restoredBy && { restoredBy }),
          ...(part && { part }),
        }));
        if (!main) return feature;
        return { ...feature, uses: main, ...(others.length > 0 && { otherUses: others }) };
      }),
    })),
  };
}

/**
 * A character's features, keyed under the character so a definition write refetches them,
 * with the uses `derived` counts folded in.
 */
export function useCharacterFeatures(id: string, derived: CharacterDerived | undefined) {
  return useQuery({
    queryKey: [...characterKey(id), "features"],
    queryFn: () => apiGet(`/characters/${id}/features`, characterFeaturesSchema),
    select: (features) => withLimitedUses(features, derived),
    enabled: id.length > 0,
    retry: retryUnlessClientError,
  });
}
