import {
  type ContentRef,
  classFeatureGrantor,
  type FeatureKey,
  featureSpellPicks,
  type HomebrewSpellPicks,
  homebrewPickGrantor,
  type SpellPick,
  spellPickKey,
} from "@dnd/character";
import type { PickGrantor } from "./spellGrantors.ts";
import type { PickedSpell } from "./spellPicks.ts";

/**
 * One pick a held feature leaves to the player, and the spells made for it. A catalog class
 * or subclass feature, and a homebrew one, carries its whole key; a homebrew feat, option or
 * race trait, its `(name, source)`.
 */
export type FeaturePickRow = {
  feature: FeatureKey | ContentRef;
  pickedFor: PickGrantor;
  pick: SpellPick;
  picked: PickedSpell[];
};

/**
 * Each pick the held features leave to the player, the catalog class and subclass features
 * first, in the order the features list them, then the `homebrew` features'. A spell picked
 * for a feature counts against the pick of its own level, or the pick that names none.
 */
export function featurePickRows(
  definition: Parameters<typeof featureSpellPicks>[0],
  picked: readonly PickedSpell[],
  homebrew: readonly HomebrewSpellPicks[] = [],
): FeaturePickRow[] {
  const offered = [
    ...featureSpellPicks(definition).map(({ feature, picks }) => ({
      feature,
      pickedFor: classFeatureGrantor(feature),
      picks,
    })),
    ...homebrew.map((held) => ({
      feature: held.feature,
      pickedFor: homebrewPickGrantor(held),
      picks: held.picks,
    })),
  ];
  return offered.flatMap(({ feature, pickedFor, picks }) => {
    const made = picked.filter(
      (spell) => spell.pickedFor && spellPickKey(spell.pickedFor) === spellPickKey(pickedFor),
    );
    return picks.map((pick) => ({
      feature,
      pickedFor,
      pick,
      picked: made.filter((spell) => pick.level === undefined || spell.level === pick.level),
    }));
  });
}

/**
 * Whether `row`'s feature offers its pick: always, unless the pick waits on a spell known
 * elsewhere that `known`, lowercased names, does not hold.
 */
export const pickOffered = ({ pick }: FeaturePickRow, known: ReadonlySet<string>) =>
  pick.ifKnown === undefined || known.has(pick.ifKnown.toLowerCase());

/** Whether `row` still owes a pick. */
export const owesPick = ({ pick, picked }: FeaturePickRow) => picked.length < pick.count;

/**
 * Whether a spell picked for `pickedFor` is one its feature grants, as Magical Secrets and
 * Mystic Arcanum do, rather than a mark on a spell the character already holds, as Spell
 * Mastery and Signature Spells do.
 */
export function grantedByFeature(
  definition: Parameters<typeof featureSpellPicks>[0],
  pickedFor: PickGrantor | undefined,
  homebrew: readonly HomebrewSpellPicks[] = [],
): boolean {
  if (pickedFor?.kind !== "classFeature") return false;
  const key = spellPickKey(pickedFor);
  const sameFeature = ({ feature, picks }: { feature: FeatureKey; picks: SpellPick[] }) =>
    spellPickKey(classFeatureGrantor(feature)) === key && picks.some(({ from }) => from !== "book");
  return (
    featureSpellPicks(definition).some(sameFeature) ||
    homebrew.some(({ feature, picks }) => "className" in feature && sameFeature({ feature, picks }))
  );
}
