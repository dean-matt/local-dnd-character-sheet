/**
 * Resolves what one definition has gained, reading `content.db` for a catalog reference
 * and `homebrew.db` for a homebrew one: each class's features up to its level, its
 * subclass's, the race's traits, the background's feature, and every feat and optional
 * feature the character holds.
 *
 * A reference nothing answers stays in its group, marked unresolved, where the derived
 * block throws instead: a missing feature leaves no number wrong, so the sheet can still
 * say which reference went missing.
 */
import {
  type CharacterFeatures,
  type CharacterOptionEntry,
  characterOptionEntrySchema,
  classFeatureVariantSchema,
  type FeatureGroup,
  type LimitedUses,
  type SheetFeature,
} from "@dnd/catalog";
import {
  type CharacterDefinition,
  type ContentRef,
  catalogRef,
  classFeatureUsesKey,
  classLevels,
  displayName,
  type EntryRef,
  entryKey,
  type FeatureKey,
  featureKey,
  featurePickOffers,
  featureUsesKey,
  houseRule,
  type Mechanic,
} from "@dnd/character";
import { z } from "zod";
import { getBackground } from "./backgrounds.ts";
import {
  type ClassFeatureRow,
  getClass,
  getClassFeatures,
  getSubclass,
  getSubclassFeatures,
} from "./classes.ts";
import { homebrewEffects, homebrewTraitUsesKeys, parseJson, raceJson } from "./derived.ts";
import { getFeat, getOptionalFeature, getUses, type UsesColumns } from "./feats.ts";
import {
  asHomebrewIdRef,
  getHomebrewBackground,
  getHomebrewClass,
  getHomebrewFeat,
  getHomebrewOptionalFeature,
  getHomebrewSubclass,
  getHomebrewSubrace,
  type HomebrewDb,
  listHomebrewClassFeatures,
  listHomebrewSubclassFeatures,
} from "./homebrew.ts";
import { getTraitUses } from "./races.ts";

type Placement = { level?: number; featureType?: string };

/** A row's limited uses under `key`, or undefined where the build read none. */
const usesOf = (row: UsesColumns | undefined, key: string): LimitedUses | undefined =>
  row?.uses && row.uses_reset ? { key, count: row.uses, reset: row.uses_reset } : undefined;

const traitUsesSchema = z.record(
  z.string(),
  z.object({ uses: z.int().min(1), reset: z.enum(["short", "long"]) }),
);

/** The row itself where it parses, not zod's copy, so a test can record each field read off it. */
const entryOf = (json: unknown): CharacterOptionEntry | undefined => {
  const parsed = json === undefined ? undefined : parseJson(characterOptionEntrySchema, json);
  return parsed && typeof json === "object" ? (json as CharacterOptionEntry) : parsed;
};

/**
 * A homebrew row's stamped source names no book, so its feature carries none, as items do.
 * A catalog feature takes its row's source, or the reference's where no row answers.
 */
const sourceOf = (ref: EntryRef, source?: string) =>
  "homebrewId" in ref ? {} : { source: source ?? ref.source };

const unresolved = (ref: EntryRef, placement: Placement = {}): SheetFeature => ({
  resolved: false,
  name: displayName(ref),
  ...sourceOf(ref),
  ...placement,
});

/**
 * A whole catalog or homebrew row as one feature, unresolved where the row is missing or
 * its `json` does not parse.
 */
export function rowFeature(
  json: unknown,
  ref: EntryRef,
  placement: Placement = {},
  uses?: LimitedUses,
): SheetFeature {
  const entry = entryOf(json);
  if (!entry) return unresolved(ref, placement);
  return {
    resolved: true,
    name: entry.name,
    ...sourceOf(ref, entry.source),
    ...placement,
    entries: entry.entries ?? [],
    ...(uses && { uses }),
  };
}

type EntryNode = Exclude<NonNullable<CharacterOptionEntry["entries"]>[number], string>;

/** A named node inside a row, such as a race's `Darkvision`, as a feature of its own. */
function nodeFeature(
  node: EntryNode,
  name: string,
  ref: EntryRef,
  source: string,
  uses?: LimitedUses,
): SheetFeature {
  return {
    resolved: true,
    name,
    ...sourceOf(ref, source),
    entries: node.entries ?? [node],
    ...(uses && { uses }),
  };
}

const isNode = (entry: string | EntryNode): entry is EntryNode => typeof entry !== "string";

/** Drops Tasha's optional class features unless the table opted into them. */
function inPlay(definition: CharacterDefinition): (row: ClassFeatureRow) => boolean {
  if (houseRule(definition, "optionalClassFeatures")) return () => true;
  return (row) => parseJson(classFeatureVariantSchema, row.json) !== true;
}

type FeatureOwner = Omit<FeatureKey, "name" | "source" | "level">;

const sameRef = (a: ContentRef) => (b: ContentRef) => a.name === b.name && a.source === b.source;

/**
 * A class's or subclass's feature rows as sheet features, with the choices folded in: a
 * feature that offers a choice carries its key, count and every option, so the sheet can
 * change it, and the option taken follows it in place of its own sorted position; the
 * options not taken drop out. A stored option no row answers is listed unresolved after
 * its feature rather than dropped. An option taken lists the features it offers after it, as
 * Infiltrator (TCE) lists Powered Steps. A feature that follows another's choice, such as
 * Storm Soul (XGE), carries no choice of its own and lists the option whose name
 * matches the one taken there. `level` is the character's level in the class, which sizes a
 * pick that grows with it.
 */
function withChoices(
  rows: ClassFeatureRow[],
  owner: FeatureOwner,
  definition: CharacterDefinition,
  effects: ReadonlyMap<string, readonly Mechanic[]>,
  level: number,
): SheetFeature[] {
  const offerOf = (row: ClassFeatureRow): FeatureKey => ({
    ...owner,
    name: row.name,
    source: row.source,
    level: row.level,
  });
  const taken = (offering: FeatureKey) =>
    definition.featureChoices.find((choice) => featureKey(choice.feature) === featureKey(offering))
      ?.options ?? [];
  const followed = (row: ClassFeatureRow) => {
    const leader = rows.find(
      (each) =>
        each.choose !== null &&
        each.name === row.follows_name &&
        each.source === row.follows_source,
    );
    return leader ? taken(offerOf(leader)).map(({ name }) => name) : [];
  };
  const asFeature = (row: ClassFeatureRow): SheetFeature => {
    const key = offerOf(row);
    const feature = rowFeature(
      row.json,
      row,
      { level: row.level },
      usesOf(row, classFeatureUsesKey(key)),
    );
    const offers = featurePickOffers(key, effects, undefined, {
      level,
      houseRules: definition.houseRules,
    });
    return offers.length > 0 && feature.resolved
      ? { ...feature, picks: { feature: key, offers } }
      : feature;
  };
  const offeredBy = (offering: ClassFeatureRow) =>
    rows
      .filter((each) => each.level === offering.level && each.offered_by_name === offering.name)
      .filter((each) => each.offered_by_source === offering.source);
  return rows.flatMap((row): SheetFeature[] => {
    if (row.offered_by_name !== null) return [];
    const placement = { level: row.level };
    const feature = asFeature(row);
    if (row.choose === null && row.follows_name === null) return [feature];
    const optionRows = offeredBy(row);
    if (row.choose === null) {
      const names = followed(row);
      return [feature, ...optionRows.filter(({ name }) => names.includes(name)).map(asFeature)];
    }
    const options = optionRows.map(({ name, source }) => ({ name, source }));
    const offering = offerOf(row);
    const chosen = taken(offering);
    return [
      { ...feature, choice: { feature: offering, count: row.choose, options } },
      ...optionRows
        .filter((each) => chosen.some(sameRef(each)))
        .flatMap((option) => [option, ...offeredBy(option)])
        .map(asFeature),
      ...chosen
        .filter((ref) => !options.some(sameRef(ref)))
        .map((ref) => unresolved(ref, placement)),
    ];
  });
}

function classGroups(
  dataDir: string,
  homebrewDb: HomebrewDb,
  definition: CharacterDefinition,
): FeatureGroup[] {
  const effects = homebrewEffects(homebrewDb);
  return classLevels(definition).flatMap(({ class: ref, level, subclass }): FeatureGroup[] => {
    const name = displayName(ref);
    const cited = asHomebrewIdRef(homebrewDb, ref, definition.edition);
    if ("homebrewId" in cited) {
      if (!getHomebrewClass(homebrewDb, cited.homebrewId)) {
        return [{ origin: "class", name, class: ref, features: [unresolved(ref)] }];
      }
      const features = listHomebrewClassFeatures(homebrewDb, cited.homebrewId)
        .filter((feature) => feature.level <= level)
        .map((feature): SheetFeature => ({ resolved: true, ...feature }));
      return [{ origin: "class", name, class: ref, features }];
    }
    if (!getClass(dataDir, cited.name, cited.source)) {
      return [{ origin: "class", name, class: ref, features: [unresolved(ref)] }];
    }
    const features = withChoices(
      getClassFeatures(dataDir, cited.name, cited.source, level).filter(inPlay(definition)),
      { className: cited.name, classSource: cited.source },
      definition,
      effects,
      level,
    );
    const groups: FeatureGroup[] = [{ origin: "class", name, class: ref, features }];
    const catalogSubclass = catalogRef(subclass);
    if (catalogSubclass) {
      groups.push(subclassGroup(dataDir, definition, effects, cited, catalogSubclass, level));
    } else if (subclass && "homebrewId" in subclass) {
      groups.push(homebrewSubclassGroup(homebrewDb, cited, subclass, level));
    }
    return groups;
  });
}

function subclassGroup(
  dataDir: string,
  definition: CharacterDefinition,
  effects: ReadonlyMap<string, readonly Mechanic[]>,
  classRef: ContentRef,
  subclass: ContentRef,
  level: number,
): FeatureGroup {
  const row = getSubclass(dataDir, subclass.name, subclass.source, classRef.name, classRef.source);
  const features = row
    ? withChoices(
        getSubclassFeatures(
          dataDir,
          classRef.name,
          classRef.source,
          row.short_name,
          row.source,
          level,
        ).filter(inPlay(definition)),
        {
          className: classRef.name,
          classSource: classRef.source,
          subclass: { shortName: row.short_name, source: row.source },
        },
        definition,
        effects,
        level,
      )
    : [unresolved(subclass)];
  return { origin: "subclass", name: subclass.name, class: classRef, features };
}

/** A homebrew subclass's features up to `level`, or one unresolved where its row is gone. */
function homebrewSubclassGroup(
  homebrewDb: HomebrewDb,
  classRef: ContentRef,
  ref: { homebrewId: string },
  level: number,
): FeatureGroup {
  const row = getHomebrewSubclass(homebrewDb, ref.homebrewId);
  if (!row) {
    return {
      origin: "subclass",
      name: displayName(ref),
      class: classRef,
      features: [unresolved(ref)],
    };
  }
  const features = listHomebrewSubclassFeatures(homebrewDb, ref.homebrewId)
    .filter((feature) => feature.level <= level)
    .map((feature): SheetFeature => ({ resolved: true, ...feature }));
  return { origin: "subclass", name: row.name, class: classRef, features };
}

/** Every named node the race or subrace row carries — `Darkvision`, `Fey Ancestry`. */
function raceGroup(
  dataDir: string,
  homebrewDb: HomebrewDb,
  definition: CharacterDefinition,
): FeatureGroup {
  const { race, subrace } = definition;
  const entry = entryOf(raceJson(dataDir, homebrewDb, definition));
  const raceName = entry && !catalogRef(subrace) ? entry.name : displayName(race);
  const subraceName =
    subrace && "homebrewId" in subrace
      ? (getHomebrewSubrace(homebrewDb, subrace.homebrewId)?.name ?? "Homebrew")
      : subrace?.name;
  const name = subraceName === undefined ? raceName : `${raceName} (${subraceName})`;
  if (!entry) return { origin: "race", name, features: [unresolved(subrace ?? race)] };
  const traitUses =
    "homebrewId" in race
      ? undefined
      : parseJson(traitUsesSchema, getTraitUses(dataDir, race, catalogRef(subrace)) ?? "null");
  const entries = entry.entries ?? [];
  const usesKeys = homebrewTraitUsesKeys(definition, entries);
  const features = entries.flatMap((node, at) => {
    if (!isNode(node) || typeof node.name !== "string") return [];
    const uses = traitUses?.[node.name];
    const limited = uses && {
      key: featureUsesKey(["trait", entryKey(race)], node.name),
      count: uses.uses,
      reset: uses.reset,
    };
    const usesKey = usesKeys?.[at];
    return [
      { ...nodeFeature(node, node.name, race, entry.source, limited), ...(usesKey && { usesKey }) },
    ];
  });
  return { origin: "race", name, features };
}

function backgroundGroup(
  dataDir: string,
  homebrewDb: HomebrewDb,
  definition: CharacterDefinition,
): FeatureGroup {
  const ref = definition.background;
  const entry = entryOf(
    "homebrewId" in ref
      ? getHomebrewBackground(homebrewDb, ref.homebrewId)?.json
      : getBackground(dataDir, ref.name, ref.source)?.json,
  );
  if (!entry) return { origin: "background", name: displayName(ref), features: [unresolved(ref)] };
  return backgroundEntryGroup(entry, ref);
}

/**
 * The node a `classic` background flags `data.isFeature` — `Feature: Shelter of the
 * Faithful`. A `one` background flags none, since its feature is the origin feat the
 * feat group already carries.
 */
export function backgroundEntryGroup(entry: CharacterOptionEntry, ref: EntryRef): FeatureGroup {
  const features = (entry.entries ?? [])
    .filter(isNode)
    .filter((node) => (node.data as { isFeature?: unknown } | undefined)?.isFeature === true)
    .map((node) =>
      nodeFeature(
        node,
        typeof node.name === "string" ? node.name.replace(/^Feature:\s*/, "") : entry.name,
        ref,
        entry.source,
      ),
    );
  return { origin: "background", name: entry.name, features };
}

function featGroup(
  dataDir: string,
  homebrewDb: HomebrewDb,
  definition: CharacterDefinition,
): FeatureGroup {
  const features = definition.feats.map(({ ref, level }) =>
    rowFeature(
      "homebrewId" in ref
        ? getHomebrewFeat(homebrewDb, ref.homebrewId)?.json
        : getFeat(dataDir, ref.name, ref.source)?.json,
      ref,
      level === undefined ? {} : { level },
      "homebrewId" in ref
        ? undefined
        : usesOf(
            getUses(dataDir, "feats", ref.name, ref.source),
            featureUsesKey(["feat", ref.source], ref.name),
          ),
    ),
  );
  return { origin: "feat", features };
}

function optionalFeatureGroup(
  dataDir: string,
  homebrewDb: HomebrewDb,
  definition: CharacterDefinition,
): FeatureGroup {
  const features = definition.optionalFeatures.map(({ ref, featureType }) =>
    rowFeature(
      "homebrewId" in ref
        ? getHomebrewOptionalFeature(homebrewDb, ref.homebrewId)?.json
        : getOptionalFeature(dataDir, ref.name, ref.source)?.json,
      ref,
      { featureType },
      "homebrewId" in ref
        ? undefined
        : usesOf(
            getUses(dataDir, "optional_features", ref.name, ref.source),
            featureUsesKey(["optionalFeature", ref.source], ref.name),
          ),
    ),
  );
  return { origin: "optionalFeature", features };
}

/** Groups in sheet order, dropping any that granted nothing. */
export function resolveCharacterFeatures(
  dataDir: string,
  homebrewDb: HomebrewDb,
  definition: CharacterDefinition,
): CharacterFeatures {
  const groups = [
    ...classGroups(dataDir, homebrewDb, definition),
    raceGroup(dataDir, homebrewDb, definition),
    backgroundGroup(dataDir, homebrewDb, definition),
    featGroup(dataDir, homebrewDb, definition),
    optionalFeatureGroup(dataDir, homebrewDb, definition),
  ];
  return { groups: groups.filter((group) => group.features.length > 0) };
}
