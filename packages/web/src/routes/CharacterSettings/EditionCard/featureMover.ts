import { type ClassGrants, weaponMasteryKinds } from "@dnd/catalog";
import type { CharacterDefinition, ContentRef, FeatureMover } from "@dnd/character";
import type { Owner } from "../../../lib/featureOfferings.ts";

/**
 * What a class, or a class's subclass, grants by the character's level in the class, keyed
 * under it: `row` is the class's or the subclass's own.
 */
export type OwnedFeatures = { owner: Owner; row: ContentRef; grants: ClassGrants };

/**
 * Finds the feature under a class's or subclass's new row that a feature of its old row
 * becomes: the one of the same name at the same place among the features of that name, so the
 * second `Expertise` (PHB) a Rogue gains becomes the second `Expertise` (XPHB). `from` and `to`
 * are what `before`'s and `after`'s rows grant, and the two hold their levels in the same
 * order. A feature of a class or subclass the player replaced with another finds none.
 */
export function featureMover(
  before: CharacterDefinition,
  after: CharacterDefinition,
  from: readonly OwnedFeatures[],
  to: readonly OwnedFeatures[],
): FeatureMover {
  return (feature) => {
    const old = from.find(
      ({ owner }) =>
        owner.className === feature.className &&
        owner.classSource === feature.classSource &&
        owner.subclass?.shortName === feature.subclass?.shortName &&
        owner.subclass?.source === feature.subclass?.source,
    );
    const at = before.levels.findIndex(
      ({ class: cls }) =>
        "name" in cls && cls.name === feature.className && cls.source === feature.classSource,
    );
    const now = after.levels[at]?.class;
    if (!old || !now || !("name" in now) || now.name !== feature.className) return undefined;
    const next = to.find(
      ({ owner, row }) =>
        owner.className === now.name &&
        owner.classSource === now.source &&
        (feature.subclass
          ? owner.subclass !== undefined && row.name === old.row.name
          : owner.subclass === undefined),
    );
    const named = (each: { name: string }) =>
      each.name.toLowerCase() === feature.name.toLowerCase();
    const place = old.grants.features
      .filter(named)
      .findIndex((each) => each.level === feature.level && each.source === feature.source);
    const found = place < 0 ? undefined : next?.grants.features.filter(named)[place];
    return (
      next && found && { ...next.owner, name: found.name, source: found.source, level: found.level }
    );
  };
}

/** How many kinds of weapon the classes' Weapon Mastery lets the character master. */
export const masteryLimit = (owned: readonly OwnedFeatures[]) =>
  owned
    .filter(({ owner }) => owner.subclass === undefined)
    .reduce((sum, { grants }) => sum + weaponMasteryKinds(grants), 0);
