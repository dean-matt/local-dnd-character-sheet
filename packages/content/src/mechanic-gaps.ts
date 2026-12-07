/**
 * The features that record neither a mechanic nor the narrative mark, sorted by the mechanic
 * kinds their rules text suggests, and the committed count per edition, source and kind that a
 * rise past fails. Every 2014 (`classic`) and 2024 (`one`) class feature, subclass feature,
 * feat, optional feature, race and subrace trait and background feature is counted; a trait is
 * one named entry of its race, subrace or background, and a subrace holds only the traits it
 * adds or changes. Every spell that can be cast on its caster and lasts is counted too, as a
 * `spellEffect`, until an ongoing effect or the narrative mark records it. Every item that prints
 * an effect lasting on its user is counted as an `itemEffect`, until an activation or the narrative
 * mark records it.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { itemEffectOnUser, spellLastsOnCaster } from "@dnd/catalog";
import {
  FEATURE_MECHANICS,
  featureCostRecorded,
  featureKey,
  featurePoolKey,
  itemEffectRecorded,
  type Mechanic,
  refKey,
  spellEffect,
  spellOngoingEffects,
} from "@dnd/character";
import type Database from "better-sqlite3";

type Kind = Mechanic["kind"] | "poolCost" | "triggered" | "spellEffect" | "itemEffect";

/**
 * A keyword match over a feature's JSON, so it misses a mechanic worded otherwise and flags
 * a mention that grants nothing; a feature matching no pattern is listed as `unclassified`.
 * Either way, recording the feature — its mechanics or the narrative mark — takes it off.
 * `uses` counts only a feature whose count the build read none of and no class pool holds.
 * `active` looks for a duration on the character's own benefit, so an effect the feature lays
 * on another creature is not one.
 * `spellDamage` looks for a bonus added to a spell's damage or healing roll.
 * `triggered` looks for an effect that waits on rolling initiative or on reducing or killing a creature.
 * `size` looks for a size category the character's own size moves through.
 * `spellEffect` is no text match: it counts a spell that can be cast on its caster and lasts,
 * with no recorded ongoing effect or narrative mark.
 * `itemEffect` is no text match either: it counts an item that prints an effect lasting on its
 * user (`itemEffectOnUser`), with no recorded activation or narrative mark.
 * `companion` looks for a creature's stat block the feature grants.
 * `dc` looks for a save DC the text states from the character, so a fixed one is not one.
 * `poolCost` counts a feature that names a cost from ki, focus points, sorcery points, Channel
 * Divinity, superiority dice or psionic energy dice and neither the cost table nor its notes list.
 */
const KIND_PATTERNS: Record<Kind, RegExp> = {
  companion: /"type":"statblock"|\{@creature [^}]+\}[^."]{0,80}\bstat block\b/i,
  dc: /\{@dc 8\}(?:\|XPHB)? \+|\bagainst your (?:\w+ )?spell save DC|\bDC equals your (?:\w+ )?spell save DC|\bDC (?:equals|is) 8 \+|\bsave DC (?:is|equals) /i,
  active:
    /\b(?:for|lasts? for) (?:the next )?(?:1|10|one) (?:minute|hour)s?\b[^.]{0,120}?\byou (?:have|gain|add|know|can sense)\b|\byou (?:have|gain|add|become|can sense)\b[^.]{0,60}?\bfor (?:1|10|one) (?:minute|hour)s?\b|\blasts? (?:for 10 minutes|until you dismiss)|\b(?:during that time|for the duration|until the end of your next turn), you (?:also )?(?:have|gain|know)\b|\bfor (?:1|10) (?:minute|hour)s?, you add\b|\bto gain [^.]{0,40}\bfor (?:1|10) (?:minute|hour)s?\b/i,
  hitDie:
    /\bwhen you roll a Hit Die\b|\bspends? (?:one|any|one or more) Hit Dic?e\b[^."]{0,40}\bhit points\b/i,
  heal: /\b(?:regain|restore)(?:s|ing)? [^."]{0,60}?\bhit points?\b/i,
  tempHp: /\btemporary hit points?\b/i,
  bonus: /\binitiative\b|hit point maximum increases/i,
  armorClass: /\bArmor Class\b|\bAC\b/,
  unarmoredBase: /\b(?:AC|Armor Class)(?:\|\w+\})? equals\b|\bcalculate your AC\b/,
  mediumArmorDexterity: /medium armor[^."]*\bDexterity\b/i,
  proficiency: /\bproficiency (?:with|in)\b|Proficiencies":/i,
  pick: /\b(?:skills?|tools?|languages?) of your choice\b/i,
  halfProficiency: /half (?:of )?your proficiency bonus/i,
  sense: /\b(?:darkvision|blindsight|tremorsense|truesight)\b|"senses":/i,
  defense: /\bresistan(?:ce|t) to\b|\bimmun(?:e|ity) to\b|"(?:resist|immune|conditionImmune)":/i,
  speed: /\b(?:walking |climbing |swimming |flying )?speed (?:increases|of|equal)\b/i,
  roll: /\b(?:advantage(?:\|XPHB\})? on|bonus to)[^."]{0,80}(?:saving throws?|checks?\b|\{@skill)|\badd [^."]{0,40}\bto (?:one|the|your|any) [^."]{0,30}\b(?:check|saving throw)|(?:saving throws?|checks?)[^."]{0,60}(?:gains? a bonus|reroll)|\breroll[^."]{0,40}(?:saving throw|check)/i,
  attack:
    /\bbonus to (?:\w+ ){0,2}(?:attack|damage) rolls\b|critical hit(?:\|XPHB\})? on a roll of|\badvantage(?:\|XPHB\})? on (?:melee weapon )?attack rolls\b|penalty to the attack roll/i,
  extraDamage: /\bextra (?:\{@damage [^}]+\} )?(?:[\w,]+ ){0,5}damage\b/i,
  spellDamage:
    /\b(?:add|adds|bonus) [^."]{0,60}\b(?:to|equal to)[^."]{0,40}\b(?:damage|healing)\b[^."]{0,40}\b(?:spell|cantrip)|\b(?:spell|cantrip)s?\b[^."]{0,80}\bto (?:one|the) (?:damage|healing) rolls?\b|\bto the damage you deal with any \w+ cantrip\b|\b(?:restores?|regains?) additional hit points\b/i,
  criticalDice: /\badditional weapon damage di(?:e|ce)\b[^."]{0,80}\bcritical hit\b/i,
  damageDice: /\bon a damage die\b[^."]{0,160}\breroll\b|\btreat any 1 or 2 on a damage die\b/i,
  martialArts: /\bin place of the normal damage\b/i,
  pool: /\byou have (?:\w+ ){1,3}dice, which are\b/i,
  convert:
    /\b(?:transform|convert)\w*[^."]{0,60}\bspell slots?\b|\bspell slots?\b[^."]{0,60}\bto (?:gain|regain) [^."]{0,40}\b(?:points?|uses?)\b|\bregain one expended spell slot\b/i,
  slotRecovery:
    /\bchoose expended spell slots to recover\b|\brecover(?:s)? expended spell slots\b/i,
  regain:
    /\bregains? (?:\d+|all|one) (?:of )?(?:your )?expended (?:sorcery points?|(?:spell slots? from your )?Pact Magic|Psionic Energy di(?:e|ce))\b/i,
  turn: /\battack (?:\w+ ){0,3}(?:twice|three times|four times)\b|\bone additional action\b|\{@action (?!Attack)[^}]+\}[^."]{0,80}\bas a (?:\{@variantrule )?(?:bonus action|reaction)\b|\bas a (?:\{@variantrule )?bonus action\b[^."]{0,20}\{@action|\bbonus action on each of your turns in combat\b|\bgranted by your Cunning Action\b/i,
  spells:
    /"additionalSpells":|\byou (?:can|may) cast (?:the )?\{@spell [^}]+\}[^."]{0,40}\b(?:at will|once)\b|\bwithout expending a spell slot\b|\balways (?:have|has) (?!prepared)[^."]{1,80}\bprepared\b|\byou (?:learn|know) (?:the )?\{@spell [^}]+\} (?:cantrip|spell)\b|\bspells? of your choice from any\b/i,
  poolCost:
    /"consumes":\{"name":"(?:Ki|Focus Point|Sorcery Point|Channel Divinity|Superiority Die|Psionic Energy Die)"|\b(?:spend|expend)s? (?:up to )?(?:\d+|a|one|two|three|four|five|six) (?:ki|focus|sorcery) points?/i,
  triggered:
    /\bwhen you (?:roll (?:for )?(?:\{@\w+ )?[Ii]nitiative|reduce [^."]{0,60}to 0 hit points|(?:kill|destroy) [^."]{0,60}with a spell)/i,
  size: /\byour size (?:increases|doubles|decreases|changes)\b|\b(?:increases|decreases) (?:its|your) size\b|\bsize category\b/i,
  spellEffect: /(?!)/,
  itemEffect: /(?!)/,
  uses: /\bnumber of times equal to\b|\bregain (?:all |one |any )?(?:of )?(?:its |your )?expended uses\b|\buse (?:it|this feature) (?:again|twice|three times)\b|\b(?:can't|cannot) (?:use|do so|cast)[^."]{0,40} again until\b/i,
};

type Bucket = Kind | "unclassified";
const KINDS = Object.keys(KIND_PATTERNS) as Kind[];
const BUCKETS: Bucket[] = [...KINDS, "unclassified"];

/** The report's sections, in print order. */
const EDITIONS = { classic: "Classic (2014)", one: "2024" } as const;
type Edition = keyof typeof EDITIONS;

type Gaps = Partial<Record<Edition, Record<string, Record<Bucket, string[]>>>>;
export type Counts = Record<Bucket, number>;
export type SourceCounts = Partial<Record<Edition, Record<string, Counts>>>;
type Baseline = Partial<Record<Edition, Record<string, Partial<Counts>>>>;

type FeatureRow = {
  name: string;
  source: string;
  edition: string;
  json: string;
  class_name?: string;
  class_source?: string;
  subclass_short_name?: string;
  subclass_source?: string;
  level?: number;
  uses: number | null;
};

/** A feature, or a trait of a race, subrace or background, as the report reads it. */
type Unit = {
  name: string;
  source: string;
  edition: string;
  json: string;
  uses: number | null;
  label: string;
  recorded: boolean;
  poolKey: string | undefined;
  /** The one kind a unit is counted under whatever its text says, for a spell. */
  kind?: Kind;
};

const RECORDED = new Set(
  FEATURE_MECHANICS.map(({ ref }) => ("className" in ref ? featureKey(ref) : refKey(ref))),
);

const RACE_RECORDED = new Set(
  FEATURE_MECHANICS.flatMap(({ ref, races }) =>
    (races ?? []).map((owner) => `${refKey(ref)}|${owner}`),
  ),
);

/** A record without a class or races, which a trait shares only where a feat has the same `(name, source)`, as Lucky is a halfling's trait and a feat. */
const SHARED_RECORDED = new Set(
  FEATURE_MECHANICS.flatMap(({ ref, races }) => ("className" in ref || races ? [] : [refKey(ref)])),
);

function keyOf(row: FeatureRow): string {
  if (row.class_name === undefined || row.class_source === undefined || row.level === undefined)
    return refKey(row);
  return featureKey({
    name: row.name,
    source: row.source,
    className: row.class_name,
    classSource: row.class_source,
    level: row.level,
    ...(row.subclass_short_name !== undefined &&
      row.subclass_source !== undefined && {
        subclass: { shortName: row.subclass_short_name, source: row.subclass_source },
      }),
  });
}

function labelOf(row: FeatureRow): string {
  const subclass = row.subclass_short_name ? ` (${row.subclass_short_name})` : "";
  const owner = row.class_name ? `, ${row.class_name}${subclass} level ${row.level}` : "";
  return `${row.name} (${row.source})${owner}`;
}

const QUERIES = [
  "SELECT name, source, edition, json, uses, class_name, class_source, level FROM class_features",
  `SELECT name, source, edition, json, uses, class_name, class_source, subclass_short_name,
          subclass_source, level
     FROM subclass_features`,
  "SELECT name, source, edition, json, uses FROM feats",
  "SELECT name, source, edition, json, uses FROM optional_features",
];

/** Entries that describe a race without granting anything the sheet applies. */
const DESCRIPTIVE_TRAITS = new Set([
  "Age",
  "Alignment",
  "Creature Type",
  "Language",
  "Languages",
  "Size",
  "Speed",
]);

type Entry = { name?: unknown };
type TraitRow = {
  name: string;
  source: string;
  edition: string;
  json: string;
  trait_uses: string | null;
  race_name?: string;
  race_source?: string;
};

const namedEntries = (json: string): (Entry & { name: string })[] =>
  ((JSON.parse(json) as { entries?: unknown[] }).entries ?? []).filter(
    (entry): entry is Entry & { name: string } =>
      typeof entry === "object" && entry !== null && typeof (entry as Entry).name === "string",
  );

function traitUnits(db: Database.Database): Unit[] {
  const feats = new Set(
    (db.prepare("SELECT name, source FROM feats").all() as { name: string; source: string }[]).map(
      refKey,
    ),
  );
  const races = db
    .prepare("SELECT name, source, edition, json, trait_uses FROM races")
    .all() as TraitRow[];
  const subraces = db
    .prepare("SELECT name, source, edition, json, trait_uses, race_name, race_source FROM subraces")
    .all() as TraitRow[];
  const backgrounds = db
    .prepare("SELECT name, source, edition, json FROM backgrounds")
    .all() as TraitRow[];
  const parentTraits = new Map(
    races.map((race) => [
      refKey(race),
      new Map(namedEntries(race.json).map((entry) => [entry.name, JSON.stringify(entry)])),
    ]),
  );
  const unit = (
    row: TraitRow,
    entry: Entry & { name: string },
    owner: string,
    whose: string,
  ): Unit => ({
    name: entry.name,
    source: row.source,
    edition: row.edition,
    json: JSON.stringify(entry),
    uses: row.trait_uses && entry.name in JSON.parse(row.trait_uses) ? 1 : null,
    label: `${entry.name} (${row.source}), ${whose}`,
    recorded:
      RACE_RECORDED.has(`${entry.name}|${row.source}|${owner}`) ||
      (feats.has(refKey({ name: entry.name, source: row.source })) &&
        SHARED_RECORDED.has(`${entry.name}|${row.source}`)),
    poolKey: undefined,
  });
  const inherited = (row: TraitRow, entry: Entry & { name: string }) =>
    parentTraits
      .get(refKey({ name: row.race_name ?? "", source: row.race_source ?? "" }))
      ?.get(entry.name) === JSON.stringify(entry);
  return [
    ...races.flatMap((row) =>
      namedEntries(row.json)
        .filter((entry) => !DESCRIPTIVE_TRAITS.has(entry.name))
        .map((entry) => unit(row, entry, refKey(row), row.name)),
    ),
    ...subraces.flatMap((row) =>
      namedEntries(row.json)
        .filter((entry) => !DESCRIPTIVE_TRAITS.has(entry.name) && !inherited(row, entry))
        .map((entry) =>
          unit(
            row,
            entry,
            `${row.race_name}|${row.race_source}|${refKey(row)}`,
            `${row.race_name} (${row.name})`,
          ),
        ),
    ),
    ...backgrounds.flatMap((row) =>
      namedEntries(row.json).flatMap((entry) => {
        const feature = /Feature: (.+)$/.exec(entry.name)?.[1];
        return feature
          ? [
              {
                ...unit(row, entry, refKey(row), row.name),
                name: feature,
                label: `${feature} (${row.source}), ${row.name}`,
                recorded: RECORDED.has(`${feature}|${row.source}`),
              },
            ]
          : [];
      }),
    ),
  ];
}

function featureUnits(db: Database.Database): Unit[] {
  return QUERIES.flatMap((query) => db.prepare(query).all() as FeatureRow[]).map((row) => ({
    name: row.name,
    source: row.source,
    edition: row.edition,
    json: row.json,
    uses: row.uses,
    label: labelOf(row),
    recorded: RECORDED.has(keyOf(row)),
    poolKey: featurePoolKey(row),
  }));
}

/** The spells that can be cast on their caster and last, each recorded once an ongoing effect or the narrative mark names it. */
function spellUnits(db: Database.Database): Unit[] {
  const rows = db.prepare("SELECT name, source, edition, json FROM spells").all() as {
    name: string;
    source: string;
    edition: string;
    json: string;
  }[];
  return rows
    .filter((row) => spellLastsOnCaster(JSON.parse(row.json)))
    .map((row) => ({
      ...row,
      uses: null,
      label: `${row.name} (${row.source}), spell`,
      recorded: spellEffect(row) !== undefined || spellOngoingEffects(row).length > 0,
      poolKey: undefined,
      kind: "spellEffect" as const,
    }));
}

/** The items that print an effect lasting on their user, each recorded once an activation or the narrative mark names it. */
function itemUnits(db: Database.Database): Unit[] {
  const rows = db
    .prepare("SELECT name, source, edition, json FROM items WHERE kind = 'item'")
    .all() as { name: string; source: string; edition: string; json: string }[];
  return rows
    .filter((row) => itemEffectOnUser(JSON.parse(row.json)))
    .map((row) => ({
      ...row,
      uses: null,
      label: `${row.name} (${row.source}), item`,
      recorded: itemEffectRecorded(row),
      poolKey: undefined,
      kind: "itemEffect" as const,
    }));
}

export function mechanicGaps(db: Database.Database): Gaps {
  const rows = [...featureUnits(db), ...traitUnits(db), ...spellUnits(db), ...itemUnits(db)].filter(
    (row) => !row.recorded,
  );
  const suggests = (row: Unit, kind: Kind) =>
    (row.kind === undefined ? KIND_PATTERNS[kind].test(row.json) : row.kind === kind) &&
    (kind !== "uses" || (row.uses === null && row.poolKey === undefined)) &&
    (kind !== "poolCost" || !featureCostRecorded(row));
  const matches = (row: Unit, bucket: Bucket) =>
    bucket === "unclassified" ? KINDS.every((kind) => !suggests(row, kind)) : suggests(row, bucket);
  const bySource = (edition: Edition) => {
    const inEdition = rows.filter((row) => row.edition === edition);
    const sources = [...new Set(inEdition.map((row) => row.source))].sort();
    return Object.fromEntries(
      sources.map((source) => [
        source,
        Object.fromEntries(
          BUCKETS.map((bucket) => [
            bucket,
            inEdition
              .filter((row) => row.source === source && matches(row, bucket))
              .map((row) => row.label)
              .sort(),
          ]),
        ),
      ]),
    ) as Record<string, Record<Bucket, string[]>>;
  };
  return Object.fromEntries(
    (Object.keys(EDITIONS) as Edition[])
      .filter((edition) => rows.some((row) => row.edition === edition))
      .map((edition) => [edition, bySource(edition)]),
  );
}

const BASELINE_FILE = join(import.meta.dirname, "../mechanic-gaps.json");

const editionsOf = (a: object, b: object) =>
  (Object.keys(EDITIONS) as Edition[]).filter((edition) => edition in a || edition in b);

const sourcesOf = (counts: Record<string, Counts> = {}, baseline: Record<string, unknown> = {}) =>
  [...new Set([...Object.keys(counts), ...Object.keys(baseline)])].sort();

export function countGaps(gaps: Gaps): SourceCounts {
  return Object.fromEntries(
    Object.entries(gaps).map(([edition, sources]) => [
      edition,
      Object.fromEntries(
        Object.entries(sources).map(([source, buckets]) => [
          source,
          Object.fromEntries(BUCKETS.map((bucket) => [bucket, buckets[bucket].length])) as Counts,
        ]),
      ),
    ]),
  );
}

export function readBaseline(file = BASELINE_FILE): Baseline {
  return JSON.parse(readFileSync(file, "utf8")) as Baseline;
}

/** The `edition source bucket` triples whose count rose past the baseline; one the baseline lacks starts at zero. */
export function risen(counts: SourceCounts, baseline: Baseline): string[] {
  return editionsOf(counts, baseline).flatMap((edition) =>
    sourcesOf(counts[edition], baseline[edition]).flatMap((source) =>
      BUCKETS.filter(
        (bucket) =>
          (counts[edition]?.[source]?.[bucket] ?? 0) > (baseline[edition]?.[source]?.[bucket] ?? 0),
      ).map((bucket) => `${edition} ${source} ${bucket}`),
    ),
  );
}

/** Writes `counts` over the baseline where nothing rose and something fell. */
export function lowerBaseline(counts: SourceCounts, file = BASELINE_FILE): boolean {
  const baseline = readBaseline(file);
  if (risen(counts, baseline).length > 0) return false;
  const same = editionsOf(counts, baseline).every((edition) =>
    sourcesOf(counts[edition], baseline[edition]).every((source) =>
      BUCKETS.every(
        (bucket) =>
          (counts[edition]?.[source]?.[bucket] ?? 0) ===
          (baseline[edition]?.[source]?.[bucket] ?? 0),
      ),
    ),
  );
  if (same) return false;
  const kept: Baseline = {};
  for (const [edition, sources] of Object.entries(counts) as [Edition, Record<string, Counts>][]) {
    const counted = Object.entries(sources).filter(([, bySource]) =>
      BUCKETS.some((bucket) => bySource[bucket] > 0),
    );
    if (counted.length > 0) kept[edition] = Object.fromEntries(counted);
  }
  writeFileSync(file, `${JSON.stringify(kept, null, 2)}\n`);
  return true;
}

function sourceLines(
  source: string,
  buckets: Record<Bucket, string[]>,
  baseline: Partial<Counts> = {},
): string[] {
  return [
    `  ${source}`,
    ...BUCKETS.filter((bucket) => buckets[bucket].length > 0).flatMap((bucket) => {
      const was = baseline[bucket] ?? 0;
      const mark = buckets[bucket].length > was ? ` — up from ${was}` : "";
      return [
        `    ${bucket} ${buckets[bucket].length}${mark}`,
        ...buckets[bucket].map((label) => `      ${label}`),
      ];
    }),
  ];
}

export function reportGaps(gaps: Gaps, baseline: Baseline): string[] {
  return [
    "Features and spells with no recorded mechanic or narrative mark, by edition, source and kind:",
    ...(Object.keys(EDITIONS) as Edition[]).flatMap((edition) => {
      const sources = gaps[edition];
      if (!sources) return [];
      return [
        EDITIONS[edition],
        ...Object.entries(sources).flatMap(([source, buckets]) =>
          sourceLines(source, buckets, baseline[edition]?.[source]),
        ),
      ];
    }),
  ];
}
