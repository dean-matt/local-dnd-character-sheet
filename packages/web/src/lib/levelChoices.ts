/**
 * The choices one character level's level-up made, read by what each record states: the
 * feats and ability increases whose `level` it is, the improvement among them; the spells it
 * was `pickedAt` and the optional features whose `level` it is; the feature choices keyed on
 * its class at the class level it reached, and on its subclass's earlier levels too where the
 * level chose the subclass.
 */
import {
  type FeatRecord,
  featTermsSchema,
  HOMEBREW_SOURCE,
  type OptionalFeaturePrerequisite,
} from "@dnd/catalog";
import {
  abilityScore,
  type CharacterDefinition,
  type ContentRef,
  classFeatureKeyOf,
  displayName,
  type EntryRef,
  entryKey,
  type FeatureKey,
  featureKey,
  featureSpellPickOffers,
  type HomebrewNames,
  type HomebrewSpellPicks,
  type Mechanic,
} from "@dnd/character";
import { candidateAt } from "./improvementFeats.ts";
import { listed } from "./listed.ts";
import {
  isPrerequisiteField,
  meetsPrerequisite,
  prerequisiteText,
  withPrerequisiteDepartures,
} from "./multiclassPrerequisites.ts";
import { prerequisiteFacts, prerequisiteNotes } from "./optionalFeaturePrerequisites.ts";

type Grantor = { kind: string; ref: EntryRef };

/**
 * What the homebrew rows a definition holds read as: the mechanics a homebrew effect rules for
 * each catalog feature, by `refKey`; each row's name, by `homebrewId`; and the spell picks each
 * held homebrew feature offers. Absent `spellPicks`, as while the derived block loads or after
 * it fails, a spell picked for a homebrew class feature stays known, since only those picks say
 * whether it came from the spellbook.
 */
export type HeldHomebrew = {
  effects?: ReadonlyMap<string, readonly Mechanic[]>;
  names?: HomebrewNames;
  spellPicks?: readonly HomebrewSpellPicks[];
};

/**
 * The `(name, source)` a pick made for `ref` stores: a homebrew row's name under the homebrew
 * source, or `undefined` where `names` lacks it. A pick names its homebrew row by name alone,
 * so while one homebrew row of a name and kind stays, a pick made for another of that name
 * stays too.
 */
const pickedRef = (ref: EntryRef, names: HomebrewNames | undefined): ContentRef | undefined => {
  if (!("homebrewId" in ref)) return ref;
  const name = names?.get(ref.homebrewId);
  return name === undefined ? undefined : { name, source: HOMEBREW_SOURCE };
};

/** Each key a pick or option made for `each` is stored under: by its ref, and by the name a spell pick stores. */
const grantorKeys = (each: Grantor, names?: HomebrewNames) => {
  const named = pickedRef(each.ref, names);
  return [each.ref, ...(named && named !== each.ref ? [named] : [])].map(
    (ref) => `${each.kind}|${entryKey(ref)}`,
  );
};

/**
 * `definition` as it stood before `level`'s level-up chose anything: the levels before it,
 * and every record but the choices that level made. A choice a later level made stays.
 */
export function withoutLevelChoices(
  definition: CharacterDefinition,
  level: number,
  { effects, names, spellPicks }: HeldHomebrew = {},
): CharacterDefinition {
  const { levels } = definition;
  const taken = levels[level - 1];
  if (!taken) return definition;
  const cls = taken.class;
  const owner = pickedRef(cls, names);
  const classLevel = levels
    .slice(0, level)
    .filter((each) => entryKey(each.class) === entryKey(cls)).length;
  const broughtBy = (feature: FeatureKey) =>
    owner !== undefined &&
    feature.className === owner.name &&
    feature.classSource === owner.source &&
    (feature.level === classLevel ||
      (feature.subclass !== undefined &&
        taken.subclass !== undefined &&
        feature.level < classLevel));
  return {
    ...definition,
    levels: levels.slice(0, level - 1),
    feats: definition.feats.filter((feat) => feat.level !== level),
    abilityIncreases: definition.abilityIncreases.filter((increase) => increase.level !== level),
    featureChoices: definition.featureChoices.filter((choice) => !broughtBy(choice.feature)),
    spells: definition.spells.flatMap((spell) => {
      if (spell.pickedAt === level) return [];
      const by = spell.pickedFor;
      if (by?.kind !== "classFeature") return [spell];
      const feature = classFeatureKeyOf(by);
      if (!broughtBy(feature)) return [spell];
      // A pick from the spellbook marked a spell the class already knew, which stays.
      const { pickedFor: _marked, ...known } = spell;
      if (spellPicks === undefined && feature.classSource === HOMEBREW_SOURCE) return [known];
      const homebrew = (spellPicks ?? []).flatMap((held) =>
        "className" in held.feature && featureKey(held.feature) === featureKey(feature)
          ? held.picks
          : [],
      );
      return [...featureSpellPickOffers(feature, effects), ...homebrew].some(
        (pick) => pick.from === "book",
      )
        ? [known]
        : [];
    }),
    optionalFeatures: definition.optionalFeatures.filter((pick) => pick.level !== level),
  };
}

/**
 * Whether a pick names a feat or optional feature `before` held and `after` does not: a
 * homebrew one by its `homebrewId`, as an option's grantor stores it, or by the name `names`
 * gives it, as a spell pick's does.
 */
export function lostGrantors(
  before: CharacterDefinition,
  after: CharacterDefinition,
  names?: HomebrewNames,
) {
  const keys = (definition: CharacterDefinition) =>
    new Set([
      ...definition.feats.flatMap(({ ref }) => grantorKeys({ kind: "feat", ref }, names)),
      ...definition.optionalFeatures.flatMap(({ ref }) =>
        grantorKeys({ kind: "optionalFeature", ref }, names),
      ),
    ]);
  const held = keys(after);
  const lost = new Set([...keys(before)].filter((key) => !held.has(key)));
  return (by: Grantor | undefined) =>
    by !== undefined && grantorKeys(by).some((key) => lost.has(key));
}

type Refusal = (
  before: CharacterDefinition,
  after: CharacterDefinition,
  level: number,
  names: HomebrewNames,
) => string[];

const subclassBuiltOn: Refusal = (before, after, level, names) => {
  const was = before.levels[level - 1];
  const now = after.levels[level - 1]?.subclass;
  if (!was?.subclass || (now && entryKey(was.subclass) === entryKey(now))) return [];
  const later = before.levels.flatMap((each, index) =>
    index >= level && entryKey(each.class) === entryKey(was.class) ? [String(index + 1)] : [],
  );
  if (later.length === 0) return [];
  const many = later.length > 1;
  return [
    `${many ? "Levels" : "Level"} ${listed(later)} ${many ? "build" : "builds"} on ${displayName(was.subclass, names)}; remove ${many ? "them" : "it"} to change the subclass.`,
  ];
};

/**
 * A later level in the old starting class or the new one, whose class level the change would
 * shift: the old class's would start over as a multiclass entry, and the new class's would
 * take a second first level.
 */
const startingClassBuiltOn: Refusal = (before, after, level, names) => {
  const was = before.levels[0]?.class;
  const now = after.levels[0]?.class;
  if (level !== 1 || !was || !now || entryKey(was) === entryKey(now)) return [];
  const shared = new Set([entryKey(was), entryKey(now)]);
  const later = before.levels.flatMap((each, index) =>
    index > 0 && shared.has(entryKey(each.class)) ? [String(index + 1)] : [],
  );
  if (later.length === 0) return [];
  const many = later.length > 1;
  return [
    `${many ? "Levels" : "Level"} ${listed(later)} ${many ? "take" : "takes"} ${displayName(was, names)} or ${displayName(now, names)}; remove ${many ? "them" : "it"} to change the starting class.`,
  ];
};

/** What the level at `index` holds that rests on its class level, which the class change shifts. */
function restingOnClassLevel(definition: CharacterDefinition, index: number, names: HomebrewNames) {
  const { class: cls, subclass } = definition.levels[index] ?? {};
  if (!cls) return [];
  const owner = pickedRef(cls, names);
  const level = index + 1;
  const classLevel = definition.levels
    .slice(0, level)
    .filter((each) => entryKey(each.class) === entryKey(cls)).length;
  return [
    subclass && "a subclass",
    (definition.feats.some((feat) => feat.level === level) ||
      definition.abilityIncreases.some((increase) => increase.level === level)) &&
      "an improvement",
    owner !== undefined &&
      definition.featureChoices.some(
        ({ feature }) =>
          feature.className === owner.name &&
          feature.classSource === owner.source &&
          feature.level === classLevel,
      ) &&
      "a feature choice",
    definition.spells.some((spell) => spell.pickedAt === level) && "a spell pick",
    definition.optionalFeatures.some((pick) => pick.level === level) && "an option pick",
  ].filter((each) => typeof each === "string");
}

/**
 * A later level in the old class or the new one that holds a subclass, improvement, feature
 * choice, spell pick or option pick: each rests on the class level the level takes, which the
 * change shifts by one. A later level holding none has nothing to leave behind.
 */
const classLevelBuiltOn: Refusal = (before, after, level, names) => {
  const was = before.levels[level - 1]?.class;
  const now = after.levels[level - 1]?.class;
  if (level === 1 || !was || !now || entryKey(was) === entryKey(now)) return [];
  const shared = new Set([entryKey(was), entryKey(now)]);
  return before.levels.flatMap((each, index) => {
    const rests =
      index >= level && shared.has(entryKey(each.class))
        ? restingOnClassLevel(before, index, names)
        : [];
    return rests.length === 0
      ? []
      : [
          `Level ${index + 1} takes ${displayName(each.class, names)} and holds ${listed(rests)}; remove it to change level ${level}'s class.`,
        ];
  });
};

const preparedDropped: Refusal = (before, after, _level, names) => {
  const kept = new Set(after.spells.map((spell) => entryKey(spell.ref)));
  return before.spells
    .filter((spell) => spell.prepared && !kept.has(entryKey(spell.ref)))
    .map((spell) => `${displayName(spell.ref, names)} is prepared; unprepare it to drop the pick.`);
};

const grantorDropped: Refusal = (before, after, _level, names) => {
  const orphaned = lostGrantors(before, after, names);
  const line = (ref: EntryRef, by: Grantor) =>
    `${displayName(ref, names)} was picked for ${displayName(by.ref, names)}; remove it to drop ${displayName(by.ref, names)}.`;
  return [
    ...after.spells.flatMap((spell) =>
      spell.pickedFor && orphaned(spell.pickedFor) ? [line(spell.ref, spell.pickedFor)] : [],
    ),
    ...after.optionalFeatures.flatMap((pick) =>
      orphaned(pick.grantedBy) ? [line(pick.ref, pick.grantedBy)] : [],
    ),
  ];
};

/** The catalog rows a later pick's prerequisite lives on: each held option's, by `entryKey`, and the feats. */
export type PrerequisiteRows = {
  options: ReadonlyMap<string, readonly OptionalFeaturePrerequisite[]>;
  feats: readonly FeatRecord[];
};

const optionShort =
  (rows: PrerequisiteRows): Refusal =>
  (before, after, _level, names) => {
    const was = prerequisiteFacts(before);
    const now = prerequisiteFacts(after);
    const held = new Set(before.optionalFeatures.map((pick) => entryKey(pick.ref)));
    return after.optionalFeatures.flatMap((pick) => {
      const needs = rows.options.get(entryKey(pick.ref));
      if (!needs || !held.has(entryKey(pick.ref)) || prerequisiteNotes(needs, was).needs) return [];
      const missing = prerequisiteNotes(needs, now).needs;
      return missing
        ? [
            `${displayName(pick.ref, names)}, picked at level ${pick.level}, needs ${missing}; remove it to make this change.`,
          ]
        : [];
    });
  };

const featShort =
  (rows: PrerequisiteRows): Refusal =>
  (before, after, level, names) =>
    after.feats.flatMap(({ ref, level: at }) => {
      const row = rows.feats.find((feat) => entryKey(feat) === entryKey(ref));
      if (at === undefined || at === level || !row) return [];
      const { prerequisites } = featTermsSchema.parse(row.json);
      const needs = prerequisites.flatMap((part) => part.scores);
      const met = (definition: CharacterDefinition) => {
        const scores = candidateAt(definition, { level: at, features: [] }).scores;
        return (
          scores === undefined ||
          prerequisites.some((part) => meetsPrerequisite(part.scores, (ability) => scores[ability]))
        );
      };
      return needs.length > 0 && met(before) && !met(after)
        ? [
            `${displayName(ref, names)}, taken at level ${at}, needs ${prerequisiteText(needs)}; remove it to make this change.`,
          ]
        : [];
    });

/**
 * Why `after`, `before` with `level`'s choices made again, cannot be written, one line per
 * dependency, naming it: a later level in the class building on a subclass the level
 * changes, a later level in the class level 1 gives up or in the one it takes up, a later
 * level in the old or new class of a level past the first, whose picks rest on its class level, a prepared
 * spell the level no longer picks, a pick made for a feat or option it no longer takes, an
 * option whose prerequisite the level's picks met, and a feat from
 * another level whose ability prerequisite the level's increases met. A prerequisite met
 * before the change and unmet after it refuses; one unmet already is the user's to keep.
 */
export const levelChoiceRefusals = (
  before: CharacterDefinition,
  after: CharacterDefinition,
  level: number,
  rows: PrerequisiteRows,
  names: HomebrewNames,
) =>
  [
    subclassBuiltOn,
    startingClassBuiltOn,
    classLevelBuiltOn,
    preparedDropped,
    grantorDropped,
    optionShort(rows),
    featShort(rows),
  ].flatMap((refusal) => refusal(before, after, level, names));

/**
 * `after`'s departures with every multiclass prerequisite its scores leave unmet noted, as the
 * level-up notes one: recorded, never refused. `added` names each note `before` lacked.
 */
export function levelChoiceDepartures(
  before: CharacterDefinition,
  after: CharacterDefinition,
  classes: Parameters<typeof withPrerequisiteDepartures>[1],
) {
  const departures = withPrerequisiteDepartures(after.departures, classes, (ability) =>
    abilityScore(after, ability),
  );
  const noted = new Set(before.departures.map((each) => each.note));
  return {
    departures,
    added: departures
      .filter((each) => isPrerequisiteField(each.field) && !noted.has(each.note))
      .map((each) => each.note),
  };
}
