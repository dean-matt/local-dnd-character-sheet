import type { ContentRef, DeityRef, EntryRef, FeatureKey } from "./refs.ts";

/**
 * The identity of a catalog row, flattened so a Map or a Set can hold it. A deity reference
 * fails to compile here, since its pair alone names two gods; `deityKey` takes it instead.
 */
export const refKey = (ref: ContentRef & { pantheon?: never }): string =>
  `${ref.name}|${ref.source}`;

/** A deity's identity, its pantheon included: `Oghma|PHB` is both the Celtic and the Faerûnian god. */
export const deityKey = (ref: DeityRef): string => `${ref.name}|${ref.source}|${ref.pantheon}`;

/** A feature's whole key, flattened: one name and source recurs across classes and levels. */
export const featureKey = (key: FeatureKey): string =>
  [
    key.name,
    key.source,
    key.className,
    key.classSource,
    key.subclass?.shortName ?? "",
    key.subclass?.source ?? "",
    key.level,
  ].join("|");

/** The class feature a spell pick was made for, as the key its mechanics are recorded under. */
export const classFeatureKeyOf = (by: {
  ref: ContentRef;
  class: ContentRef;
  level: number;
  subclass?: { shortName: string; source: string };
}): FeatureKey => ({
  ...by.ref,
  className: by.class.name,
  classSource: by.class.source,
  level: by.level,
  ...(by.subclass && { subclass: by.subclass }),
});

/**
 * A row's whole key for a spell block choice: its kind, its reference, and the class or
 * race a subclass or subrace belongs to, since a name and source alone collide across them.
 */
export const spellBlockKey = (grantor: {
  kind: string;
  ref: ContentRef;
  class?: ContentRef;
  race?: ContentRef;
}): string => {
  const parent = grantor.class ?? grantor.race;
  return `${grantor.kind}|${refKey(grantor.ref)}|${parent ? refKey(parent) : ""}`;
};

/** Rejects a list naming the same thing twice, where a duplicate would double-count. */
export const isUnique = <T>(items: T[], key: (item: T) => string): boolean =>
  new Set(items.map(key)).size === items.length;

/**
 * A reference flattened for comparison, tagged so a homebrew id cannot spell a catalog
 * pair. Exported because a caller building a catalog lookup keys it the same way.
 */
export const entryKey = (ref: EntryRef): string =>
  "homebrewId" in ref ? `homebrew|${ref.homebrewId}` : `catalog|${refKey(ref)}`;

/**
 * One taking of an option: its type, its row, and the spell it improves where it takes one,
 * so an option taken once per spell holds one taking per spell and at most one unchosen.
 */
export const optionalFeaturePickKey = (pick: {
  featureType: string;
  ref: EntryRef;
  spell?: ContentRef;
}): string => `${pick.featureType}|${entryKey(pick.ref)}|${pick.spell ? refKey(pick.spell) : ""}`;

/** A class resource pool: its class, then the table's `resource_key`, which holds no `|`. */
export const classResourceKey = (pool: { class: EntryRef; key: string }): string =>
  `${entryKey(pool.class)}|${pool.key}`;

/**
 * A feature's entry in the state's `featureUses`: what grants it, then its name, which holds
 * no `|`. The name comes last so a reader can name the feature from the key alone.
 */
export const featureUsesKey = (grantor: readonly string[], name: string): string =>
  [...grantor, name].join("|");

/** A class or subclass feature's entry in the state's `featureUses`. */
export const classFeatureUsesKey = (feature: FeatureKey): string =>
  featureUsesKey(
    [
      "feature",
      feature.className,
      feature.classSource,
      feature.subclass?.shortName ?? "",
      feature.subclass?.source ?? "",
      String(feature.level),
      feature.source,
    ],
    feature.name,
  );

/**
 * An inventory entry's item, which is its `ref` expanded by any `variant`: `Barding`
 * weighs twice the armor it expands, so a base item alone cannot key a weight.
 */
export const itemKey = (entry: { ref: EntryRef; variant?: ContentRef | undefined }): string =>
  entry.variant ? `${entryKey(entry.ref)}|variant|${refKey(entry.variant)}` : entryKey(entry.ref);
