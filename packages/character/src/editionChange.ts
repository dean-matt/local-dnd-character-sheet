/**
 * Moves a definition to the other edition's rules: each catalog row it names becomes the row
 * of the same name that edition prints, or the row the player chose in its place, or goes
 * where the player removed it. What only one edition has goes with it: weapon masteries
 * leave a classic character, and an Ability Score Improvement becomes the 2024 feat or back.
 *
 * Pure: the caller finds the counterparts, keyed by `editionPickKey`, and lands what the new
 * rows grant. Spells a row granted leave here, for the caller to add the new rows' own.
 * A pick with no counterpart and no choice keeps its old row and is listed `unresolved`, so
 * the caller refuses to save until each is resolved. Levels, their rolled hit points, scores,
 * money, notes, appearance and backstory carry over as they are.
 */
import type { Edition } from "@dnd/rules";
import type { CharacterDefinition } from "./definition.ts";
import { IMPROVEMENT_FEAT } from "./improvements.ts";
import { entryKey, refKey } from "./keys.ts";
import type { ContentRef, EntryRef, FeatureKey } from "./refs.ts";

export type EditionPickType =
  | "class"
  | "subclass"
  | "race"
  | "subrace"
  | "background"
  | "feat"
  | "optionalFeature"
  | "spell"
  | "item"
  | "skill"
  | "language";

/**
 * One catalog row the character names. `parent` is a subclass's class name or a subrace's race
 * name; `under` is the name of the row that replaces that parent, where the player replaced it,
 * so a replacement for this pick is found under the new row.
 */
export type EditionPick = {
  type: EditionPickType;
  ref: ContentRef;
  parent?: string;
  under?: string;
};

/**
 * A pick's row under the other edition. A fighting style changes list with the edition — a
 * classic one is an option, a 2024 one a feat — so `as` names the list the row sits in where
 * that is not the pick's own, and `featureTypes` the codes a classic option carries.
 */
export type Counterpart = ContentRef & {
  as?: "feat" | "optionalFeature";
  featureTypes?: readonly string[];
};

export const editionPickKey = (pick: EditionPick): string =>
  `${pick.type}|${refKey(pick.ref)}|${pick.parent ?? ""}`;

/** A row the player chose in a pick's place, or `null` where they removed it. */
export type EditionChoice = EntryRef | null;

/**
 * Rows no edition prints, which stay as they are: a homebrew skill, held by `(name, HB)`, and
 * a race typed past the catalog, held by `(name, Custom)`.
 */
const UNCONVERTED_SOURCES = new Set(["HB", "Custom"]);

export type EditionChange = {
  definition: CharacterDefinition;
  /** Each pick with no counterpart that the player has neither replaced nor removed. */
  unresolved: EditionPick[];
  /** Each pick that moves, and the row it becomes. */
  moved: { pick: EditionPick; to: EntryRef }[];
  /** Each homebrew pick, which stays as it is. */
  kept: { type: EditionPickType; ref: EntryRef }[];
  /**
   * Each class feature whose choice or spell pick found no feature under the new class, by
   * name, for the player to make again on the sheet. The choice stays stored and applies
   * nothing, so changing back restores it.
   */
  rechoose: string[];
};

/** The feature under the new class a feature of the old one becomes, `undefined` where none. */
export type FeatureMover = (feature: FeatureKey) => FeatureKey | undefined;

type Definition = CharacterDefinition;
type Level = Definition["levels"][number];
type Feat = Definition["feats"][number];
type Spell = Definition["spells"][number];

const catalogOnly = (ref: EntryRef): ContentRef | undefined =>
  "homebrewId" in ref || UNCONVERTED_SOURCES.has(ref.source) ? undefined : ref;

/** Each catalog row `definition` names that changes with the edition, each once. */
export function editionPicks(definition: Definition): EditionPick[] {
  const picks = new Map<string, EditionPick>();
  const add = (type: EditionPickType, ref: EntryRef | undefined, parent?: EntryRef) => {
    const found = ref && catalogOnly(ref);
    if (!found) return;
    const parentName = parent && "name" in parent ? parent.name : undefined;
    if ((type === "subclass" || type === "subrace") && parentName === undefined) return;
    const pick = { type, ref: found, ...(parentName && { parent: parentName }) };
    picks.set(editionPickKey(pick), pick);
  };
  for (const level of definition.levels) {
    add("class", level.class);
    add("subclass", level.subclass, level.class);
  }
  add("race", definition.race);
  add("subrace", definition.subrace, definition.race);
  add("background", definition.background);
  for (const feat of definition.feats) if (!isImprovementFeat(feat)) add("feat", feat.ref);
  for (const option of definition.optionalFeatures) add("optionalFeature", option.ref);
  for (const spell of definition.spells) if (!spell.granted) add("spell", spell.ref);
  for (const entry of definition.inventory) {
    add("item", entry.ref);
    add("item", entry.variant);
    add("language", entry.languagePick);
  }
  for (const skill of definition.proficiencies.skills) add("skill", skill.ref);
  for (const language of definition.proficiencies.languages) add("language", language);
  return [...picks.values()];
}

const isImprovementFeat = (feat: Feat) =>
  "name" in feat.ref && refKey(feat.ref) === refKey(IMPROVEMENT_FEAT);

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** `overrides` with each moved row's key segment renamed, so an override follows its skill or class. */
function movedOverrides(
  overrides: Definition["overrides"],
  moved: EditionChange["moved"],
): Definition["overrides"] {
  const renames = moved.flatMap(({ pick, to }) =>
    "name" in to && refKey(to) !== refKey(pick.ref)
      ? [
          {
            from: new RegExp(`(^|[.|])${escapeRegExp(refKey(pick.ref))}(?=$|[.|])`, "g"),
            to: `$1${refKey(to)}`,
          },
        ]
      : [],
  );
  if (renames.length === 0) return overrides;
  return Object.fromEntries(
    Object.entries(overrides).map(([key, value]) => [
      renames.reduce((each, rename) => each.replace(rename.from, rename.to), key),
      value,
    ]),
  );
}

/** `overrides` without those keyed to a row in `refs`, which left the character. */
function withoutOverridesOf(
  overrides: Definition["overrides"],
  refs: readonly ContentRef[],
): Definition["overrides"] {
  if (refs.length === 0) return overrides;
  const segments = refs.map((ref) => new RegExp(`(^|[.|])${escapeRegExp(refKey(ref))}(?=$|[.|])`));
  return Object.fromEntries(
    Object.entries(overrides).filter(([key]) => !segments.some((segment) => segment.test(key))),
  );
}

/**
 * The improvements `definition` took, in `edition`'s shape: a classic improvement that raised
 * scores becomes the 2024 `Ability Score Improvement` feat its class grants at that level, and
 * that feat becomes a classic improvement, its increases granted by the class.
 */
function movedImprovements(
  definition: Definition,
  edition: Edition,
): Pick<Definition, "feats" | "abilityIncreases"> {
  const { feats, abilityIncreases, levels } = definition;
  if (edition === "classic") {
    const levelsOf = new Set(
      feats.flatMap((feat) =>
        isImprovementFeat(feat) && feat.grantedBy?.kind === "class" && feat.level
          ? [feat.level]
          : [],
      ),
    );
    return {
      feats: feats.filter((feat) => !isImprovementFeat(feat)),
      abilityIncreases: abilityIncreases.map((increase) =>
        increase.grantedBy === "feat" && increase.level && levelsOf.has(increase.level)
          ? { ...increase, grantedBy: "class" }
          : increase,
      ),
    };
  }
  const raised = [
    ...new Set(
      abilityIncreases.flatMap((increase) =>
        increase.grantedBy === "class" && increase.level ? [increase.level] : [],
      ),
    ),
  ];
  return {
    feats: [
      ...feats,
      ...raised.flatMap((level): Feat[] => {
        const cls = levels[level - 1]?.class;
        return cls
          ? [{ ref: IMPROVEMENT_FEAT, grantedBy: { kind: "class", ref: cls }, level }]
          : [];
      }),
    ],
    abilityIncreases: abilityIncreases.map((increase) =>
      increase.grantedBy === "class" ? { ...increase, grantedBy: "feat" } : increase,
    ),
  };
}

const rowOf = ({ name, source }: Counterpart): ContentRef => ({ name, source });

type ClassOrSubclass = Extract<
  NonNullable<Feat["grantedBy"]>,
  { kind: "class" } | { kind: "subclass" }
>;
const byClass = (by: { kind: string } | undefined): by is ClassOrSubclass =>
  by?.kind === "class" || by?.kind === "subclass";

/** The fighting-style code `featureTypes` holds for the class `by` names, `FS:F` for a Fighter. */
function styleCode(featureTypes: readonly string[], by: ClassOrSubclass): string | undefined {
  const cls = by.kind === "class" ? by.ref : by.class;
  const initial = "name" in cls ? cls.name[0]?.toUpperCase() : undefined;
  const styles = featureTypes.filter((code) => code.startsWith("FS:"));
  return styles.find((code) => code === `FS:${initial}`) ?? styles[0] ?? featureTypes[0];
}

/** A 2024 fighting-style feat as the classic option `cross` names, `undefined` where it names none. */
function asOption(
  cross: Counterpart | undefined,
  ref: EntryRef,
  by: ClassOrSubclass,
  level: number | undefined,
): Definition["optionalFeatures"][number] | undefined {
  const featureType = cross && styleCode(cross.featureTypes ?? [], by);
  return featureType ? { ref, featureType, grantedBy: by, ...(level && { level }) } : undefined;
}

/**
 * `definition` under `edition`. `counterparts` holds each pick's row under that edition, `null`
 * or absent where it prints none; `choices` holds what the player chose in a pick's place.
 *
 * A row the player removes takes with it what it granted: the feats, options, spell picks and
 * spell-list choices it entitled, the increases a feat taken at an improvement placed, and the
 * overrides keyed to it. A fighting style moves between `optionalFeatures` and `feats` with its
 * counterpart, which holds only where a class or subclass entitled it.
 */
export function changeEdition(
  definition: Definition,
  edition: Edition,
  counterparts: ReadonlyMap<string, Counterpart | null>,
  choices: ReadonlyMap<string, EditionChoice> = new Map(),
  features: FeatureMover = () => undefined,
): EditionChange {
  const rechoose = new Set<string>();
  const unresolved = new Map<string, EditionPick>();
  const moved = new Map<string, EditionChange["moved"][number]>();
  const kept = new Map<string, EditionChange["kept"][number]>();
  /** The `editionPickKey` of each row that leaves, removed by the player or with its grantor. */
  const gone = new Set<string>();
  const goneRefs: ContentRef[] = [];

  const pickOf = (type: EditionPickType, ref: EntryRef, parent?: EntryRef) => {
    const found = catalogOnly(ref);
    const parentName = parent && "name" in parent ? parent.name : undefined;
    if (!found || ((type === "subclass" || type === "subrace") && parentName === undefined))
      return undefined;
    const pick: EditionPick = { type, ref: found, ...(parentName && { parent: parentName }) };
    return pick;
  };
  const leave = (pick: EditionPick | undefined) => {
    if (!pick) return;
    gone.add(editionPickKey(pick));
    goneRefs.push(pick.ref);
  };

  /**
   * What `ref` becomes: its new row, `null` where removed, or itself where unresolved or
   * homebrew. A counterpart `accept` refuses leaves the pick unresolved. `under` is the row
   * that now stands in for `parent`.
   */
  function move<T extends EntryRef>(
    type: EditionPickType,
    ref: T,
    parent?: EntryRef,
    { accept, under }: { accept?: (to: Counterpart) => boolean; under?: EntryRef } = {},
  ): T | EntryRef | null {
    const pick = pickOf(type, ref, parent);
    if (!pick) {
      kept.set(`${type}|${entryKey(ref)}`, { type, ref });
      return ref;
    }
    const key = editionPickKey(pick);
    const chosen = choices.get(key);
    if (chosen === null) {
      leave(pick);
      return null;
    }
    const to = chosen ?? counterpartOf(key, accept);
    if (to === undefined) {
      hold(pick, under);
      return ref;
    }
    moved.set(key, { pick, to });
    return to;
  }
  /** The row `key`'s counterpart names, where it lies in the pick's own list or `accept` takes it. */
  function counterpartOf(key: string, accept?: (to: Counterpart) => boolean) {
    const counterpart = counterparts.get(key) ?? undefined;
    return counterpart && (!counterpart.as || accept?.(counterpart) === true)
      ? rowOf(counterpart)
      : undefined;
  }
  /** Lists `pick` as unresolved, naming the row that stands in for its parent where one does. */
  function hold(pick: EditionPick, under: EntryRef | undefined) {
    const underName = under && "name" in under ? under.name : undefined;
    unresolved.set(editionPickKey(pick), {
      ...pick,
      ...(underName && underName !== pick.parent && { under: underName }),
    });
  }
  /** The counterpart `ref` crosses to another list through, where no choice replaced it. */
  const crossing = (type: EditionPickType, ref: EntryRef): Counterpart | undefined => {
    const pick = pickOf(type, ref);
    if (!pick) return undefined;
    const key = editionPickKey(pick);
    if (choices.has(key)) return undefined;
    const counterpart = counterparts.get(key);
    return counterpart?.as && counterpart.as !== type ? counterpart : undefined;
  };
  /** `move` for a row the definition cannot go without, which a choice replaces and never removes. */
  const required = (type: EditionPickType, ref: EntryRef) => move(type, ref) ?? ref;
  /**
   * `move` for a nested reference a grantor names, which follows its row and never asks
   * itself: `null` where that row left.
   */
  const follow = <T extends EntryRef>(
    type: EditionPickType,
    ref: T,
    parent?: EntryRef,
  ): T | null => {
    const pick = pickOf(type, ref, parent);
    if (!pick) return ref;
    const key = editionPickKey(pick);
    if (gone.has(key)) return null;
    const chosen = choices.get(key);
    const counterpart = counterparts.get(key);
    return (chosen ?? (counterpart ? rowOf(counterpart) : ref)) as T;
  };
  /** A grantor with each reference it names followed, or `null` where one of them left. */
  function followGrantor<G extends { kind: EditionPickType; ref: EntryRef }>(by: G): G | null {
    if ("class" in by) {
      const parent = by.class as EntryRef;
      const ref = follow(by.kind, by.ref, parent);
      const cls = follow("class", parent);
      return ref && cls ? { ...by, ref, class: cls } : null;
    }
    if ("race" in by) {
      const parent = by.race as EntryRef;
      const ref = follow(by.kind, by.ref, parent);
      const race = follow("race", parent);
      return ref && race ? { ...by, ref, race } : null;
    }
    const ref = follow(by.kind, by.ref);
    return ref ? { ...by, ref } : null;
  }

  const improved = movedImprovements(definition, edition);

  const levels = definition.levels.map((level): Level => {
    const cls = required("class", level.class);
    const subclass =
      level.subclass && move("subclass", level.subclass, level.class, { under: cls });
    const { subclass: _old, ...rest } = level;
    return { ...rest, class: cls, ...(subclass && { subclass: subclass as ContentRef }) };
  });

  const raceRef = required("race", definition.race);
  const subrace =
    definition.subrace && move("subrace", definition.subrace, definition.race, { under: raceRef });

  /** The levels whose improvement took a feat that left, so the increases it placed go too. */
  const emptiedLevels = new Set<number>();
  const crossedOptions: Definition["optionalFeatures"] = [];
  const crossedFeats: Feat[] = [];

  const feats = improved.feats.flatMap((feat): Feat[] => {
    const by = feat.grantedBy && followGrantor(feat.grantedBy);
    const drop = () => {
      leave(pickOf("feat", feat.ref));
      if (feat.level) emptiedLevels.add(feat.level);
      return [];
    };
    if (by === null) return drop();
    if (isImprovementFeat(feat)) return [{ ...feat, ...(by && { grantedBy: by }) }];
    const ref = move("feat", feat.ref, undefined, {
      accept: (to) => to.as === "optionalFeature" && byClass(by),
    });
    if (ref === null) return drop();
    const option = byClass(by)
      ? asOption(crossing("feat", feat.ref), ref, by, feat.level)
      : undefined;
    if (option) {
      crossedOptions.push(option);
      return [];
    }
    return [{ ...feat, ref, ...(by && { grantedBy: by }) }];
  });

  for (const option of definition.optionalFeatures) {
    const pick = pickOf("optionalFeature", option.ref);
    if (pick && choices.get(editionPickKey(pick)) === null) leave(pick);
  }
  let optionalFeatures = definition.optionalFeatures;
  // An option can grant another, so a removal reaches the options under it over repeated passes.
  for (let before = -1; before !== optionalFeatures.length; ) {
    before = optionalFeatures.length;
    optionalFeatures = optionalFeatures.flatMap((option) => {
      const pick = pickOf("optionalFeature", option.ref);
      if (pick && gone.has(editionPickKey(pick))) return [];
      const by = followGrantor(option.grantedBy);
      if (by === null) {
        leave(pick);
        return [];
      }
      return [option];
    });
  }
  optionalFeatures = optionalFeatures.flatMap((option) => {
    const by = followGrantor(option.grantedBy) ?? option.grantedBy;
    const ref = move("optionalFeature", option.ref, undefined, {
      accept: (to) => to.as === "feat" && byClass(by),
    });
    if (ref === null) return [];
    if (crossing("optionalFeature", option.ref) && byClass(by)) {
      crossedFeats.push({ ref, grantedBy: by, ...(option.level && { level: option.level }) });
      return [];
    }
    return [{ ...option, ref, grantedBy: by }];
  });

  const nameOf = (ref: EntryRef | undefined) => (ref && "name" in ref ? ref.name : undefined);
  /**
   * Whether the character still holds the class, and for a subclass feature the subclass, a
   * feature of the old edition belongs to: under the other edition's row of the same name,
   * not one the player replaced it with or removed.
   */
  const stillHeld = (feature: { className: string; subclass?: unknown }) =>
    definition.levels.some(
      (level, at) =>
        nameOf(level.class) === feature.className &&
        nameOf(levels[at]?.class) === feature.className &&
        (!feature.subclass ||
          (level.subclass !== undefined &&
            nameOf(levels[at]?.subclass) === nameOf(level.subclass))),
    );
  const featureChoices = definition.featureChoices.map((choice) => {
    const feature = features(choice.feature);
    if (feature) return { ...choice, feature };
    if (stillHeld(choice.feature)) rechoose.add(choice.feature.name);
    return choice;
  });

  type PickedFor = NonNullable<Spell["pickedFor"]>;
  const pickedFor = (by: PickedFor): PickedFor | null => {
    if (by.kind === "classFeature") {
      const feature = features({
        name: by.ref.name,
        source: by.ref.source,
        className: by.class.name,
        classSource: by.class.source,
        level: by.level,
        ...(by.subclass && { subclass: by.subclass }),
      });
      if (feature) {
        const { name, source, className, classSource, level, subclass } = feature;
        return {
          kind: "classFeature",
          ref: { name, source },
          class: { name: className, source: classSource },
          level,
          ...(subclass && { subclass }),
        };
      }
      if (stillHeld({ className: by.class.name, subclass: by.subclass })) rechoose.add(by.ref.name);
      const cls = follow("class", by.class) as ContentRef | null;
      return cls && { ...by, class: cls };
    }
    return followGrantor(by);
  };
  const spells = definition.spells.flatMap((spell): Spell[] => {
    if (spell.granted) return [];
    const by = spell.pickedFor && pickedFor(spell.pickedFor);
    if (by === null) return [];
    const ref = move("spell", spell.ref);
    if (ref === null) return [];
    const origin = spell.origin && (follow("class", spell.origin) as ContentRef);
    return [{ ...spell, ref, ...(origin && { origin }), ...(by && { pickedFor: by }) }];
  });

  const spellBlocks = definition.spellBlocks.flatMap((choice) => {
    const grantor = followGrantor(choice.grantor);
    return grantor ? [{ ...choice, grantor }] : [];
  });

  const removedHolders = new Set<string>();
  const inventory = definition.inventory.flatMap((entry) => {
    const ref = move("item", entry.ref);
    if (ref === null) {
      if (entry.id) removedHolders.add(entry.id);
      return [];
    }
    const variant = entry.variant && move("item", entry.variant);
    const languagePick = entry.languagePick && move("language", entry.languagePick);
    const { variant: _v, variantOverride, languagePick: _l, ...rest } = entry;
    return [
      {
        ...rest,
        ref,
        ...(variant && {
          variant: variant as ContentRef,
          ...(variantOverride && { variantOverride }),
        }),
        ...(languagePick && { languagePick: languagePick as ContentRef }),
      },
    ];
  });
  const placed = inventory.map(({ inside, ...entry }) =>
    inside === undefined || removedHolders.has(inside) ? entry : { ...entry, inside },
  );

  const { proficiencies } = definition;
  const skills = proficiencies.skills.flatMap((skill) => {
    const ref = move("skill", skill.ref);
    return ref === null ? [] : [{ ...skill, ref: ref as ContentRef }];
  });
  const languages = proficiencies.languages.flatMap((language) => {
    const ref = move("language", language);
    return ref === null ? [] : [ref as ContentRef];
  });

  const background = required("background", definition.background);
  const movedList = [...moved.values()];
  const { subrace: _oldSubrace, weaponMasteries, ...rest } = definition;
  return {
    definition: {
      ...rest,
      edition,
      levels,
      race: raceRef,
      ...(subrace && { subrace: subrace as ContentRef }),
      background,
      abilityIncreases: improved.abilityIncreases.filter(
        (increase) =>
          !(increase.grantedBy === "feat" && increase.level && emptiedLevels.has(increase.level)),
      ),
      feats: [...feats, ...crossedFeats],
      optionalFeatures: [...optionalFeatures, ...crossedOptions],
      spells,
      spellBlocks,
      featureChoices,
      inventory: placed,
      proficiencies: { ...proficiencies, skills, languages },
      weaponMasteries: edition === "classic" ? [] : weaponMasteries,
      overrides: movedOverrides(withoutOverridesOf(definition.overrides, goneRefs), movedList),
    },
    unresolved: [...unresolved.values()],
    moved: movedList,
    kept: [...kept.values()],
    rechoose: [...rechoose],
  };
}
