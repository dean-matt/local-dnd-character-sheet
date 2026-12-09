/**
 * The spell picks the class and subclass features a character holds leave to the player,
 * by feature, and the grantor a pick made for one is stored under.
 */
import type { CharacterDefinition } from "./definition.ts";
import type { SpellPick } from "./featureMechanics.ts";
import { type HoldsFeatures, heldFeatures, spellPicks } from "./heldFeatures.ts";
import { classFeatureKeyOf, featureKey, spellBlockKey } from "./keys.ts";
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

/**
 * A homebrew row as far as a spell pick made for one of its features names it: a feat or
 * option by its name, a race or subrace by its named entries, a class or subclass by its own
 * name and its features' names and levels.
 */
export type PickNamer =
  | { kind: "feat" | "optionalFeature"; name: string }
  | { kind: "race"; entries: unknown }
  | { kind: "class"; name: string; features: readonly { name: string; level: number }[] }
  | {
      kind: "subclass";
      name: string;
      class: ContentRef;
      features: readonly { name: string; level: number }[];
    };

/** The name of each named entry, a race trait. */
const entryNames = (entries: unknown): string[] =>
  Array.isArray(entries)
    ? entries.flatMap((entry: unknown) =>
        typeof entry === "object" &&
        entry !== null &&
        "name" in entry &&
        typeof entry.name === "string" &&
        entry.name !== ""
          ? [entry.name]
          : [],
      )
    : [];

/** The grantor a pick made for each feature `row` holds would store, `source` its own. */
export function pickGrantorsOf(row: PickNamer, source: string): SpellPickedFor[] {
  const ref = (name: string) => ({ name, source });
  const features = (owner: Omit<FeatureKey, "name" | "source" | "level">) =>
    "features" in row
      ? row.features.map(({ name, level }) =>
          classFeatureGrantor({ ...ref(name), ...owner, level }),
        )
      : [];
  switch (row.kind) {
    case "feat":
    case "optionalFeature":
      return [{ kind: row.kind, ref: ref(row.name) }];
    case "race":
      return entryNames(row.entries).map((name) => ({ kind: "race" as const, ref: ref(name) }));
    case "class":
      return features({ className: row.name, classSource: source });
    case "subclass":
      return features({
        className: row.class.name,
        classSource: row.class.source,
        subclass: { shortName: row.name, source },
      });
  }
}

/** A pick's grantor flattened, so a Set can hold it: a class feature by its whole key. */
export const spellPickKey = (by: SpellPickedFor): string =>
  by.kind === "classFeature"
    ? `classFeature|${featureKey(classFeatureKeyOf(by))}`
    : spellBlockKey(by);

/**
 * The grantors among `before` that `after` no longer names: the features a save turning a
 * homebrew row's features from `before` to `after` renames, moves or drops, whose picks a
 * character would keep as spells picked for nothing.
 */
export function orphanedPickGrantors(
  before: readonly SpellPickedFor[],
  after: readonly SpellPickedFor[],
): SpellPickedFor[] {
  const kept = new Set(after.map(spellPickKey));
  return before.filter((by) => !kept.has(spellPickKey(by)));
}

/** Whether any of `spells` was picked for one of `grantors`. */
export function picksFor(
  spells: CharacterDefinition["spells"],
  grantors: readonly SpellPickedFor[],
): boolean {
  const keys = new Set(grantors.map(spellPickKey));
  return spells.some(
    ({ pickedFor }) => pickedFor !== undefined && keys.has(spellPickKey(pickedFor)),
  );
}
