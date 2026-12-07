/**
 * The spell picks the class and subclass features a character holds leave to the player,
 * by feature, and the grantor a pick made for one is stored under.
 */
import type { CharacterDefinition } from "./definition.ts";
import type { SpellPick } from "./featureMechanics.ts";
import { type HoldsFeatures, heldFeatures, spellPicks } from "./heldFeatures.ts";
import type { ContentRef, FeatureKey } from "./refs.ts";

type SpellPickedFor = NonNullable<CharacterDefinition["spells"][number]["pickedFor"]>;
export type ClassFeatureGrantor = Extract<SpellPickedFor, { kind: "classFeature" }>;

/** What a pick made for `feature` stores. */
export const classFeatureGrantor = ({
  name,
  source,
  className,
  classSource,
  level,
  subclass,
}: FeatureKey): ClassFeatureGrantor => ({
  kind: "classFeature",
  ref: { name, source },
  class: { name: className, source: classSource },
  level,
  ...(subclass && { subclass }),
});

/** A held homebrew feature that has the player pick spells: what holds it, its key, and its picks. */
export type HomebrewSpellPicks = {
  origin: "class" | "subclass" | "race" | "feat" | "optionalFeature";
  feature: FeatureKey | ContentRef;
  picks: SpellPick[];
};

/**
 * Each homebrew feat, option, class feature, subclass feature and race trait the definition
 * holds whose recorded mechanics have the player pick spells. A catalog feature's picks are
 * `featureSpellPicks`'s.
 */
export const homebrewSpellPicks = (definition: HoldsFeatures): HomebrewSpellPicks[] =>
  heldFeatures(definition).flatMap(({ entry, origin, own }) => {
    const picks = spellPicks(entry);
    return own && origin !== "spell" && picks.length > 0
      ? [{ origin, feature: entry.ref, picks }]
      : [];
  });

/**
 * What a pick made for a homebrew feature stores: a class or subclass feature's key, as a
 * catalog one's, and for a feat, option or race trait the grantor kind that offers the same
 * pick, naming the row by its `(name, source)`.
 */
export const homebrewPickGrantor = ({ origin, feature }: HomebrewSpellPicks): SpellPickedFor =>
  "className" in feature
    ? classFeatureGrantor(feature)
    : { kind: origin === "feat" || origin === "optionalFeature" ? origin : "race", ref: feature };

/** Each held class or subclass feature that has the player pick spells, with its picks. */
export function featureSpellPicks(
  definition: HoldsFeatures,
): { feature: FeatureKey; picks: SpellPick[] }[] {
  return heldFeatures(definition).flatMap(({ entry }) => {
    const { ref } = entry;
    if (!("className" in ref)) return [];
    const picks = spellPicks(entry);
    return picks.length > 0 ? [{ feature: ref, picks }] : [];
  });
}
