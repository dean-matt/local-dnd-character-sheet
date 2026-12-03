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
import type { ContentRef, EntryRef } from "./refs.ts";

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

/** One catalog row the character names. `parent` is a subclass's class name or a subrace's race name. */
export type EditionPick = { type: EditionPickType; ref: ContentRef; parent?: string };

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
};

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

/**
 * `definition` under `edition`. `counterparts` holds each pick's row under that edition, `null`
 * or absent where it prints none; `choices` holds what the player chose in a pick's place.
 */
export function changeEdition(
  definition: Definition,
  edition: Edition,
  counterparts: ReadonlyMap<string, ContentRef | null>,
  choices: ReadonlyMap<string, EditionChoice> = new Map(),
): EditionChange {
  const unresolved = new Map<string, EditionPick>();
  const moved = new Map<string, EditionChange["moved"][number]>();
  const kept = new Map<string, EditionChange["kept"][number]>();

  /** What `ref` becomes: its new row, `null` where removed, or itself where unresolved or homebrew. */
  function move<T extends EntryRef>(
    type: EditionPickType,
    ref: T,
    parent?: EntryRef,
  ): T | ContentRef | EntryRef | null {
    const found = catalogOnly(ref);
    const parentName = parent && "name" in parent ? parent.name : undefined;
    if (!found || ((type === "subclass" || type === "subrace") && parentName === undefined)) {
      kept.set(`${type}|${entryKey(ref)}`, { type, ref });
      return ref;
    }
    const pick: EditionPick = { type, ref: found, ...(parentName && { parent: parentName }) };
    const key = editionPickKey(pick);
    const chosen = choices.get(key);
    if (chosen === null) return null;
    const to = chosen ?? counterparts.get(key) ?? undefined;
    if (to === undefined) {
      unresolved.set(key, pick);
      return ref;
    }
    moved.set(key, { pick, to });
    return to;
  }
  /** `move` for a row the definition cannot go without, which a choice replaces and never removes. */
  const required = (type: EditionPickType, ref: EntryRef) => move(type, ref) ?? ref;
  /** `move` for a nested reference a grantor names, which follows its row and never asks itself. */
  const follow = <T extends EntryRef>(type: EditionPickType, ref: T, parent?: EntryRef): T => {
    const found = catalogOnly(ref);
    const parentName = parent && "name" in parent ? parent.name : undefined;
    if (!found) return ref;
    const key = editionPickKey({
      type,
      ref: found,
      ...(parentName && { parent: parentName }),
    });
    const to = choices.get(key) ?? counterparts.get(key);
    return (to ?? ref) as T;
  };
  const followContent = (type: EditionPickType, ref: ContentRef, parent?: ContentRef) =>
    follow(type, ref, parent) as ContentRef;

  const improved = movedImprovements(definition, edition);

  const levels = definition.levels.map((level): Level => {
    const subclass = level.subclass && move("subclass", level.subclass, level.class);
    const { subclass: _old, ...rest } = level;
    return {
      ...rest,
      class: required("class", level.class),
      ...(subclass && { subclass }),
    };
  });

  const raceRef = required("race", definition.race);
  const subrace = definition.subrace && move("subrace", definition.subrace, definition.race);

  const feats = improved.feats.flatMap((feat): Feat[] => {
    const ref = isImprovementFeat(feat) ? feat.ref : move("feat", feat.ref);
    if (ref === null) return [];
    const by = feat.grantedBy;
    const grantedBy: Feat["grantedBy"] =
      by === undefined
        ? undefined
        : by.kind === "subclass"
          ? {
              ...by,
              ref: followContent("subclass", by.ref, by.class),
              class: followContent("class", by.class),
            }
          : by.kind === "subrace"
            ? {
                ...by,
                ref: followContent("subrace", by.ref, by.race),
                race: followContent("race", by.race),
              }
            : { ...by, ref: follow(by.kind, by.ref) };
    return [{ ...feat, ref, ...(grantedBy && { grantedBy }) }];
  });

  const optionalFeatures = definition.optionalFeatures.flatMap((option) => {
    const ref = move("optionalFeature", option.ref);
    if (ref === null) return [];
    const by = option.grantedBy;
    const grantedBy: typeof by =
      by.kind === "subclass"
        ? { ...by, ref: follow("subclass", by.ref, by.class), class: follow("class", by.class) }
        : { ...by, ref: follow(by.kind, by.ref) };
    return [{ ...option, ref, grantedBy }];
  });

  type PickedFor = NonNullable<Spell["pickedFor"]>;
  const pickedFor = (by: PickedFor): PickedFor => {
    if (by.kind === "classFeature") return { ...by, class: followContent("class", by.class) };
    if (by.kind === "subrace")
      return {
        ...by,
        ref: followContent("subrace", by.ref, by.race),
        race: followContent("race", by.race),
      };
    return { ...by, ref: followContent(by.kind, by.ref) };
  };
  const spells = definition.spells.flatMap((spell): Spell[] => {
    if (spell.granted) return [];
    const ref = move("spell", spell.ref);
    if (ref === null) return [];
    return [
      {
        ...spell,
        ref,
        ...(spell.origin && { origin: followContent("class", spell.origin) }),
        ...(spell.pickedFor && { pickedFor: pickedFor(spell.pickedFor) }),
      },
    ];
  });

  const spellBlocks = definition.spellBlocks.map((choice) => {
    const by = choice.grantor;
    const grantor: typeof by =
      by.kind === "subclass"
        ? {
            ...by,
            ref: followContent("subclass", by.ref, by.class),
            class: followContent("class", by.class),
          }
        : by.kind === "subrace"
          ? {
              ...by,
              ref: followContent("subrace", by.ref, by.race),
              race: followContent("race", by.race),
            }
          : { ...by, ref: followContent(by.kind, by.ref) };
    return { ...choice, grantor };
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

  const movedList = [...moved.values()];
  const { subrace: _oldSubrace, weaponMasteries, ...rest } = definition;
  return {
    definition: {
      ...rest,
      edition,
      levels,
      race: raceRef,
      ...(subrace && { subrace }),
      background: required("background", definition.background),
      abilityIncreases: improved.abilityIncreases,
      feats,
      optionalFeatures,
      spells,
      spellBlocks,
      inventory: placed,
      proficiencies: { ...proficiencies, skills, languages },
      weaponMasteries: edition === "classic" ? [] : weaponMasteries,
      overrides: movedOverrides(definition.overrides, movedList),
    },
    unresolved: [...unresolved.values()],
    moved: movedList,
    kept: [...kept.values()],
  };
}
