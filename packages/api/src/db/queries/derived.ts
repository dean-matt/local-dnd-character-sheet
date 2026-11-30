/**
 * Resolves the `CharacterCatalog` `deriveCharacter` takes for one definition, reading
 * `content.db` for a catalog reference and `homebrew.db` for a homebrew one.
 *
 * A casting ability that resolves to nothing is left out, which `deriveCharacter` reads as
 * no spellcasting; an item that resolves to nothing adds no armor and weighs nothing. A
 * class or a race has no such reading — a guessed hit die invents hit points, and a
 * guessed size moves carrying capacity — so either one missing throws
 * `UnresolvedReference`.
 */

import {
  abilityGrantSchema,
  ammunitionTraitSchema,
  armorBurdenSchema,
  armorTraitSchema,
  casterProgressionSchema,
  castingStartLevelSchema,
  containerTraitSchema,
  defenseTraitSchema,
  featGrantsSchema,
  HOMEBREW_SOURCE,
  itemAdvantageSchema,
  itemAdvantagesOf,
  itemBonusSchema,
  itemSkillGrantsSchema,
  mergeHomebrewSubrace,
  type PreparedSpellCount,
  preparationRuleSchema,
  raceTraitsSchema,
  senseGrantsSchema,
  spellcastingAbilitySchema,
  weaponTraitSchema,
} from "@dnd/catalog";
import {
  type Ability,
  type AmmunitionTrait,
  type ArmorBurdenTrait,
  type ArmorTrait,
  type CasterTable,
  type CharacterCatalog,
  type CharacterDefinition,
  type ClassResourceCell,
  type ContainerTrait,
  type ContentRef,
  catalogRef,
  classFeatureUsesKey,
  classLevels,
  type DefenseTrait,
  type EntryRef,
  entryKey,
  type FeatGrantTrait,
  type FeatureKey,
  featureUsesKey,
  type HomebrewFeature,
  type HomebrewGranted,
  type ItemAbilityTrait,
  type ItemAdvantageTrait,
  type ItemBonusTrait,
  type ItemDefenseTrait,
  type ItemSenseTrait,
  type ItemSkillTrait,
  itemKey,
  type Mechanic,
  mechanicListSchema,
  type Preparation,
  refKey,
  type SkillTrait,
  totalLevel,
  type WeaponTrait,
} from "@dnd/character";
import { ABILITIES, HIT_DICE, type HitDie } from "@dnd/rules";
import { type ZodType, z } from "zod";
import {
  getCasterRows,
  getClass,
  getClassResources,
  getFirstSpellSlotLevel,
  getSubclass,
  getWeaponMasteryCount,
} from "./classes.ts";
import { getFeat } from "./feats.ts";
import {
  asHomebrewIdRef,
  getHomebrewClass,
  getHomebrewFeat,
  getHomebrewOptionalFeature,
  getHomebrewRace,
  getHomebrewSubclass,
  getHomebrewSubrace,
  type HomebrewDb,
  listHomebrewClassFeatures,
  listHomebrewClassResources,
  listHomebrewSkills,
  listHomebrewSubclassFeatures,
} from "./homebrew.ts";
import { listHomebrewFeatureEffects } from "./homebrew-feature-effects.ts";
import { type ItemFacts, itemWeights, resolveItemRows } from "./inventory.ts";
import { getBaseItemMasteries } from "./items.ts";
import { getRace, getSubrace } from "./races.ts";
import { listSkills } from "./skills.ts";

/** A class or race reference no catalog row or homebrew row answers. */
export class UnresolvedReference extends Error {
  override name = "UnresolvedReference";
}

const describe = (ref: EntryRef): string =>
  "homebrewId" in ref ? `homebrew ${ref.homebrewId}` : `${ref.name} (${ref.source})`;

/** A `json` column parsed against `schema`, `undefined` where either step fails. */
export function parseJson<T>(schema: ZodType<T>, json: unknown): T | undefined {
  const value = typeof json === "string" ? JSON.parse(json) : json;
  const parsed = schema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

const isHitDie = (faces: number): faces is HitDie =>
  (HIT_DICE as readonly number[]).includes(faces);

const isAbility = (value: string | null): value is Ability =>
  (ABILITIES as readonly (string | null)[]).includes(value);

type ClassFacts = { hitDie: number; json: unknown };

function classFacts(
  dataDir: string,
  homebrewDb: HomebrewDb,
  ref: EntryRef,
): ClassFacts | undefined {
  if ("homebrewId" in ref) return getHomebrewClass(homebrewDb, ref.homebrewId);
  const row = getClass(dataDir, ref.name, ref.source);
  return row && { hitDie: row.hit_die, json: row.json };
}

/**
 * The class's own casting ability from its first spell slot, else the subclass's from the
 * lowest class level its `additionalSpells` names. Paladin (PHB) casts from 2nd level and
 * Path of the Ancestral Guardian from 10th. Only a catalog class has a table or a subclass
 * row to read, so a homebrew class casts from 1st. A subclass listing no spells counts
 * from the level it is taken, which holds for Way of the Four Elements but would show a
 * save DC early for one that casts later without listing its spells.
 */
function castingAbility(
  dataDir: string,
  definition: CharacterDefinition,
  ref: EntryRef,
  classJson: unknown,
): Ability | undefined {
  const own = parseJson(spellcastingAbilitySchema, classJson);
  if ("homebrewId" in ref) return own;
  const key = entryKey(ref);
  const classLevels = definition.levels.filter((level) => entryKey(level.class) === key);
  if (own !== undefined) {
    const start = getFirstSpellSlotLevel(dataDir, ref.name, ref.source) ?? 1;
    return classLevels.length < start ? undefined : own;
  }
  const subclass = catalogRef(classLevels.find((level) => level.subclass)?.subclass);
  if (!subclass) return undefined;
  const row = getSubclass(dataDir, subclass.name, subclass.source, ref.name, ref.source);
  if (!row) return undefined;
  const start = parseJson(castingStartLevelSchema, row.json);
  if (start !== undefined && classLevels.length < start) return undefined;
  return parseJson(spellcastingAbilitySchema, row.json);
}

const printedPreparation = (count: PreparedSpellCount): Preparation | undefined =>
  count.prepares ? { printed: count.count } : undefined;

const slotTotals = (rows: { slot_level: number; slots: number }[]) =>
  rows.map((row) => ({ level: row.slot_level, total: row.slots }));

/**
 * The table a catalog class casts from at the character's level in it: its own, else its
 * subclass's where a third caster such as the Eldritch Knight states one. A homebrew
 * class has no table to read, so it gets a save DC and no slots.
 */
function casterTable(
  dataDir: string,
  definition: CharacterDefinition,
  ref: EntryRef,
  classJson: unknown,
): CasterTable | undefined {
  if ("homebrewId" in ref) return undefined;
  const key = entryKey(ref);
  const classLevels = definition.levels.filter((level) => entryKey(level.class) === key);
  const subclass = catalogRef(classLevels.find((entry) => entry.subclass)?.subclass);
  const rows = getCasterRows(dataDir, ref, subclass, classLevels.length);
  const rule = parseJson(preparationRuleSchema, classJson);
  const prepares = rule ? { rule } : printedPreparation(rows.prepared);
  const withPreparation = (table: CasterTable, preparation = prepares): CasterTable =>
    preparation ? { ...table, preparation } : table;

  const own = parseJson(casterProgressionSchema, classJson);
  if (own) return withPreparation({ progression: own, slots: slotTotals(rows.slots) });
  const progression = rows.subclass && parseJson(casterProgressionSchema, rows.subclass.json);
  if (rows.subclass && progression) {
    return withPreparation(
      { progression, slots: slotTotals(rows.subclass.slots) },
      prepares ?? printedPreparation(rows.subclass.prepared),
    );
  }
  return undefined;
}

export function raceJson(
  dataDir: string,
  homebrewDb: HomebrewDb,
  definition: CharacterDefinition,
): unknown {
  const { race, subrace } = definition;
  const catalogSubrace = catalogRef(subrace);
  if (!("homebrewId" in race) && catalogSubrace)
    return getSubrace(dataDir, catalogSubrace.name, catalogSubrace.source, race.name, race.source)
      ?.json;
  const raceRow =
    "homebrewId" in race
      ? getHomebrewRace(homebrewDb, race.homebrewId)?.json
      : getRace(dataDir, race.name, race.source)?.json;
  if (!subrace || !("homebrewId" in subrace)) return raceRow;
  const subraceRow = getHomebrewSubrace(homebrewDb, subrace.homebrewId)?.json;
  const raceEntry = typeof raceRow === "string" ? JSON.parse(raceRow) : raceRow;
  return raceEntry && subraceRow && mergeHomebrewSubrace(raceEntry, subraceRow);
}

/**
 * Every entry whose row is armor or a shield, keyed by `itemKey`, equipped or not: armor
 * class reads the equipped ones, and a missing armor proficiency reads them all.
 */
function armorTraits(
  definition: CharacterDefinition,
  rows: readonly (ItemFacts | undefined)[],
): Map<string, ArmorTrait> {
  const armor = new Map<string, ArmorTrait>();
  definition.inventory.forEach((entry, index) => {
    const row = rows[index];
    if (!row) return;
    const trait = parseJson(armorTraitSchema, row.json);
    if (trait) armor.set(itemKey(entry), { ...trait, name: row.name });
  });
  return armor;
}

/** A `{@itemMastery}` reference as an item writes it, `Topple|XPHB`, which is always the 2024 book's. */
function masteryRef(uid: string): ContentRef {
  const [name = uid, source = "XPHB"] = uid.split("|");
  return { name, source };
}

/** The `baseItem` uid a row names, lowercase as upstream writes it, in a list that is empty for none. */
function baseUid(row: ItemFacts): string[] {
  const uid = row.json.baseItem;
  return typeof uid === "string" ? [uid.toLowerCase()] : [];
}

const ranged = ({
  range,
  ammoType,
  reload,
}: Pick<WeaponTrait, "range" | "ammoType" | "reload">) => ({
  ...(range && { range }),
  ...(ammoType && { ammoType }),
  ...(reload && { reload }),
});

/**
 * Every entry whose row states a weapon, keyed by `itemKey`. A proficiency names the base
 * weapon, so a named magic item answers to the `baseItem` it states and a magic variant to
 * its base item's name. A magic bonus traces to the variant that grants it, or to the row
 * itself; a homebrew row has no `(name, source)` to trace to. A magic item that states no
 * mastery takes its base item's.
 */
function weaponTraits(
  dataDir: string,
  definition: CharacterDefinition,
  rows: readonly (ItemFacts | undefined)[],
): Map<string, WeaponTrait> {
  const weapons = new Map<string, WeaponTrait>();
  const traits = rows.map((row) => (row ? parseJson(weaponTraitSchema, row.json) : undefined));
  const inherited = getBaseItemMasteries(
    dataDir,
    rows.flatMap((row, index) => {
      const trait = traits[index];
      return row && trait && !trait.mastery ? baseUid(row) : [];
    }),
  );
  definition.inventory.forEach((entry, index) => {
    const row = rows[index];
    const trait = traits[index];
    if (!row || !trait) return;
    const mastery = (trait.mastery ?? inherited.get(baseUid(row)[0] ?? "") ?? []).map(masteryRef);
    const { ref, variant } = entry;
    const catalog = "homebrewId" in ref ? undefined : ref;
    const reference = variant ?? catalog;
    weapons.set(itemKey(entry), {
      kind: trait.kind,
      ...(trait.properties && { properties: trait.properties }),
      ...(trait.damage && { damage: trait.damage.dice }),
      ...(trait.versatileDamage && { versatileDamage: trait.versatileDamage }),
      ...(mastery.length > 0 && { mastery }),
      name: trait.baseName ?? catalog?.name ?? row.name,
      category: trait.category,
      ...ranged(trait),
      damageType: trait.damage?.type ?? null,
      bonus: { ...trait.bonus, ...(reference && { reference }) },
    });
  });
  return weapons;
}

/**
 * Every entry whose row is ammunition, keyed by `itemKey`: a pack stands for its contents
 * and any other ammunition for itself. A homebrew row has no `(name, source)` to match.
 */
function ammunition(
  definition: CharacterDefinition,
  rows: readonly (ItemFacts | undefined)[],
): Map<string, AmmunitionTrait> {
  const held = new Map<string, AmmunitionTrait>();
  definition.inventory.forEach((entry, index) => {
    const row = rows[index];
    const trait = row && parseJson(ammunitionTraitSchema, row.json);
    if (!trait || "homebrewId" in entry.ref) return;
    const { name, source } = entry.ref;
    held.set(
      itemKey(entry),
      trait.contents ?? [{ uid: `${name}|${source}`.toLowerCase(), count: 1 }],
    );
  });
  return held;
}

const grantsAny = (trait: DefenseTrait) =>
  trait.resist.length +
    trait.immune.length +
    trait.conditionImmune.length +
    trait.vulnerable.length >
  0;

const raceDefenses = (json: unknown) =>
  parseJson(defenseTraitSchema, json) ?? {
    resist: [],
    resistChoice: [],
    immune: [],
    conditionImmune: [],
    vulnerable: [],
  };

/** Every entry whose row grants a resistance, an immunity or a vulnerability, keyed by `itemKey`. */
function itemDefenses(
  definition: CharacterDefinition,
  rows: readonly (ItemFacts | undefined)[],
): Map<string, ItemDefenseTrait> {
  const defenses = new Map<string, ItemDefenseTrait>();
  definition.inventory.forEach((entry, index) => {
    const row = rows[index];
    const trait = row && parseJson(defenseTraitSchema, row.json);
    if (!trait || !grantsAny(trait)) return;
    defenses.set(itemKey(entry), {
      resist: trait.resist,
      immune: trait.immune,
      conditionImmune: trait.conditionImmune,
      vulnerable: trait.vulnerable,
      name: row.name,
      requiresAttunement: row.requiresAttunement,
    });
  });
  return defenses;
}

const raceSenses = (json: unknown) => parseJson(senseGrantsSchema, json) ?? [];

/** Every entry whose row grants a sense, keyed by `itemKey`. */
function itemSenses(
  definition: CharacterDefinition,
  rows: readonly (ItemFacts | undefined)[],
): Map<string, ItemSenseTrait> {
  const senses = new Map<string, ItemSenseTrait>();
  definition.inventory.forEach((entry, index) => {
    const row = rows[index];
    const granted = row && parseJson(senseGrantsSchema, row.json);
    if (!row || !granted?.length) return;
    senses.set(itemKey(entry), {
      name: row.name,
      requiresAttunement: row.requiresAttunement,
      senses: granted,
    });
  });
  return senses;
}

/**
 * The homebrew skills of the character's edition that its proficiencies cite, so a skill
 * joins the sheet's list only on the characters that added it.
 */
function homebrewSkills(homebrewDb: HomebrewDb, definition: CharacterDefinition): SkillTrait[] {
  const cited = new Set(
    definition.proficiencies.skills
      .filter(({ ref }) => ref.source === HOMEBREW_SOURCE)
      .map(({ ref }) => ref.name.toLowerCase()),
  );
  return listHomebrewSkills(homebrewDb)
    .filter((row) => row.edition === definition.edition && cited.has(row.name.toLowerCase()))
    .map((row) => ({
      ref: { name: row.name, source: HOMEBREW_SOURCE },
      ability: row.json.ability,
    }));
}

/** Every entry whose row grants a skill proficiency or expertise, keyed by `itemKey`. */
function itemSkills(
  definition: CharacterDefinition,
  rows: readonly (ItemFacts | undefined)[],
): Map<string, ItemSkillTrait> {
  const skills = new Map<string, ItemSkillTrait>();
  definition.inventory.forEach((entry, index) => {
    const row = rows[index];
    const granted = row && parseJson(itemSkillGrantsSchema, row.json);
    if (!row || !granted) return;
    skills.set(itemKey(entry), {
      ...granted,
      name: row.name,
      requiresAttunement: row.requiresAttunement,
    });
  });
  return skills;
}

/** Every entry whose row sets or raises a score, keyed by `itemKey`. */
function itemAbilities(
  definition: CharacterDefinition,
  rows: readonly (ItemFacts | undefined)[],
): Map<string, ItemAbilityTrait> {
  const abilities = new Map<string, ItemAbilityTrait>();
  definition.inventory.forEach((entry, index) => {
    const row = rows[index];
    const grant = row && parseJson(abilityGrantSchema, row.json);
    if (!grant) return;
    abilities.set(itemKey(entry), {
      ...grant,
      name: row.name,
      requiresAttunement: row.requiresAttunement,
    });
  });
  return abilities;
}

/** Every entry whose row adds a bonus or changes a trait, keyed by `itemKey`. */
function itemBonuses(
  definition: CharacterDefinition,
  rows: readonly (ItemFacts | undefined)[],
): Map<string, ItemBonusTrait> {
  const bonuses = new Map<string, ItemBonusTrait>();
  definition.inventory.forEach((entry, index) => {
    const row = rows[index];
    const bonus = row && parseJson(itemBonusSchema, row.json);
    if (!bonus) return;
    bonuses.set(itemKey(entry), {
      ...bonus,
      name: row.name,
      requiresAttunement: row.requiresAttunement,
    });
  });
  return bonuses;
}

/** Every entry whose row states a Stealth penalty or a Strength requirement, keyed by `itemKey`. */
function armorBurdens(
  definition: CharacterDefinition,
  rows: readonly (ItemFacts | undefined)[],
): Map<string, ArmorBurdenTrait> {
  const burdens = new Map<string, ArmorBurdenTrait>();
  definition.inventory.forEach((entry, index) => {
    const row = rows[index];
    const burden = row && parseJson(armorBurdenSchema, row.json);
    if (!burden) return;
    burdens.set(itemKey(entry), {
      ...burden,
      name: row.name,
      requiresAttunement: row.requiresAttunement,
    });
  });
  return burdens;
}

/** Every entry whose row states a container capacity, keyed by `itemKey`. */
function containers(
  definition: CharacterDefinition,
  rows: readonly (ItemFacts | undefined)[],
): Map<string, ContainerTrait> {
  const held = new Map<string, ContainerTrait>();
  definition.inventory.forEach((entry, index) => {
    const row = rows[index];
    const trait = row && parseJson(containerTraitSchema, row.json);
    if (trait) held.set(itemKey(entry), { ...trait, name: row.name });
  });
  return held;
}

const advantageListSchema = z.array(itemAdvantageSchema);

/**
 * Every entry whose item grants advantage or disadvantage, keyed by `itemKey`. A catalog
 * entry reads the mapping under its magic variant when it names one, since the variant is
 * where the effect comes from, and under the item itself otherwise; a homebrew item states
 * its own.
 */
function itemAdvantages(
  definition: CharacterDefinition,
  rows: readonly (ItemFacts | undefined)[],
): Map<string, ItemAdvantageTrait> {
  const advantages = new Map<string, ItemAdvantageTrait>();
  definition.inventory.forEach((entry, index) => {
    const row = rows[index];
    if (!row) return;
    const catalog = "homebrewId" in entry.ref ? undefined : (entry.variant ?? entry.ref);
    const effects = catalog
      ? itemAdvantagesOf(catalog.name, catalog.source)
      : parseJson(advantageListSchema, row.json.advantage);
    if (!effects?.length) return;
    advantages.set(itemKey(entry), {
      name: row.name,
      requiresAttunement: row.requiresAttunement,
      effects,
    });
  });
  return advantages;
}

/** Every feat the definition holds whose row answers, keyed by `entryKey`. */
function featGrants(
  dataDir: string,
  homebrewDb: HomebrewDb,
  definition: CharacterDefinition,
): Map<string, FeatGrantTrait> {
  const grants = new Map<string, FeatGrantTrait>();
  for (const { ref } of definition.feats) {
    const key = entryKey(ref);
    if (grants.has(key)) continue;
    const row =
      "homebrewId" in ref
        ? getHomebrewFeat(homebrewDb, ref.homebrewId)
        : getFeat(dataDir, ref.name, ref.source);
    const trait = row && parseJson(featGrantsSchema, row.json);
    if (row && trait) grants.set(key, { ...trait, name: row.name });
  }
  return grants;
}

/** Each homebrew feat and optional feature the definition holds whose row records mechanics, keyed by `homebrewId`. */
function homebrewFeatures(
  homebrewDb: HomebrewDb,
  definition: CharacterDefinition,
): Map<string, HomebrewFeature> {
  const features = new Map<string, HomebrewFeature>();
  const held = [
    ...definition.feats.map(({ ref }) => ({ ref, get: getHomebrewFeat })),
    ...definition.optionalFeatures.map(({ ref }) => ({ ref, get: getHomebrewOptionalFeature })),
  ];
  for (const { ref, get } of held) {
    if (!("homebrewId" in ref)) continue;
    const row = get(homebrewDb, ref.homebrewId);
    const mechanics = row && parseJson(mechanicListSchema, row.json.mechanics);
    if (row && mechanics)
      features.set(ref.homebrewId, { ref: { name: row.name, source: HOMEBREW_SOURCE }, mechanics });
  }
  return features;
}

const traitSchema = z.looseObject({ name: z.string().min(1), mechanics: mechanicListSchema });

type FeatureOwner = Omit<FeatureKey, "name" | "source" | "level">;

/** The features of one class or subclass its `levels` have reached whose recorded mechanics the sheet can read. */
function grantedFeatures(
  features: ReturnType<typeof listHomebrewClassFeatures>,
  owner: FeatureOwner,
  levels: number,
): HomebrewGranted[] {
  return features.flatMap((feature) => {
    const mechanics = parseJson(mechanicListSchema, feature.mechanics);
    if (!mechanics || feature.level > levels) return [];
    const ref = { ...owner, name: feature.name, source: HOMEBREW_SOURCE, level: feature.level };
    const origin = owner.subclass ? ("subclass" as const) : ("class" as const);
    return [{ origin, ref, levels, mechanics, usesKey: classFeatureUsesKey(ref) }];
  });
}

/** A homebrew subclass's features, none where the subclass is a catalog one or its row is gone. */
function grantedBySubclass(
  homebrewDb: HomebrewDb,
  owner: FeatureOwner,
  subclass: EntryRef | undefined,
  level: number,
): HomebrewGranted[] {
  const named =
    subclass && "homebrewId" in subclass && getHomebrewSubclass(homebrewDb, subclass.homebrewId);
  if (!named) return [];
  return grantedFeatures(
    listHomebrewSubclassFeatures(homebrewDb, named.id),
    { ...owner, subclass: { shortName: named.name, source: HOMEBREW_SOURCE } },
    level,
  );
}

/** The features of each homebrew class and subclass the definition holds. */
function grantedByLevels(homebrewDb: HomebrewDb, definition: CharacterDefinition) {
  return classLevels(definition).flatMap(({ class: ref, level, subclass }) => {
    const cited = asHomebrewIdRef(homebrewDb, ref, definition.edition);
    const row = "homebrewId" in cited ? getHomebrewClass(homebrewDb, cited.homebrewId) : undefined;
    const catalog = catalogRef(cited);
    const owner = row
      ? { className: row.name, classSource: HOMEBREW_SOURCE }
      : catalog && { className: catalog.name, classSource: catalog.source };
    if (!owner) return [];
    const ofClass =
      row && "homebrewId" in cited
        ? grantedFeatures(listHomebrewClassFeatures(homebrewDb, cited.homebrewId), owner, level)
        : [];
    return [...ofClass, ...grantedBySubclass(homebrewDb, owner, subclass, level)];
  });
}

/** The traits of a homebrew race or subrace that record mechanics, read from the merged row `race`. */
function grantedTraits(definition: CharacterDefinition, race: unknown): HomebrewGranted[] {
  const homebrew =
    "homebrewId" in definition.race || (definition.subrace && "homebrewId" in definition.subrace);
  const row = homebrew
    ? parseJson(z.looseObject({ entries: z.array(z.unknown()).optional() }), race)
    : undefined;
  return (row?.entries ?? []).flatMap((node) => {
    const trait = traitSchema.safeParse(node).data;
    if (!trait) return [];
    return [
      {
        origin: "race" as const,
        ref: { name: trait.name, source: HOMEBREW_SOURCE },
        levels: totalLevel(definition),
        mechanics: trait.mechanics,
        usesKey: featureUsesKey(["trait", entryKey(definition.race)], trait.name),
      },
    ];
  });
}

/**
 * Each homebrew class feature, subclass feature and race trait the definition holds whose row
 * records mechanics; a list the sheet cannot read is left out. `race` is the character's race
 * row with its subrace merged in.
 */
const homebrewGranted = (
  homebrewDb: HomebrewDb,
  definition: CharacterDefinition,
  race: unknown,
): HomebrewGranted[] => [
  ...grantedByLevels(homebrewDb, definition),
  ...grantedTraits(definition, race),
];

/** Each homebrew effect's mechanics, keyed by `refKey` of the catalog feature it rules for; a row the schema no longer reads is left out. */
export function homebrewEffects(homebrewDb: HomebrewDb): Map<string, Mechanic[]> {
  return new Map(
    listHomebrewFeatureEffects(homebrewDb).flatMap((row) => {
      const mechanics = parseJson(mechanicListSchema, row.mechanics);
      return mechanics ? [[refKey(row), mechanics] as const] : [];
    }),
  );
}

/** Per catalog class, how many kinds of weapon its Weapon Mastery allows at the character's level in it. */
function weaponMasteryKinds(dataDir: string, definition: CharacterDefinition): Map<string, number> {
  const kinds = new Map<string, number>();
  const seen = new Set<string>();
  for (const { class: ref } of definition.levels) {
    const key = entryKey(ref);
    if ("homebrewId" in ref || seen.has(key)) continue;
    seen.add(key);
    const level = definition.levels.filter((each) => entryKey(each.class) === key).length;
    const count = getWeaponMasteryCount(dataDir, ref.name, ref.source, level);
    if (count > 0) kinds.set(key, count);
  }
  return kinds;
}

/**
 * Per class, the resource columns its table and its catalog subclass's table print at the
 * character's level in it, or the homebrew class's resources that have a value at that
 * level. A level with no value, or a maximum of 0, prints no cell, never the level before's.
 */
function classResources(
  dataDir: string,
  homebrewDb: HomebrewDb,
  definition: CharacterDefinition,
): Map<string, ClassResourceCell[]> {
  const cells = new Map<string, ClassResourceCell[]>();
  for (const group of classLevels(definition)) {
    const ref = group.class;
    const cited = asHomebrewIdRef(homebrewDb, ref, definition.edition);
    if ("homebrewId" in cited) {
      cells.set(
        entryKey(ref),
        listHomebrewClassResources(homebrewDb, cited.homebrewId).flatMap(
          ({ name, maximums, resets }) => {
            const maximum = maximums[group.level - 1];
            if (!maximum) return [];
            const rest = resets === "short-rest" ? "short" : resets === "long-rest" ? "long" : null;
            return [{ key: name, value: String(maximum), homebrew: { resets: rest } }];
          },
        ),
      );
      continue;
    }
    const subclass =
      group.subclass && !("homebrewId" in group.subclass) ? group.subclass : undefined;
    const rows = getClassResources(dataDir, cited.name, cited.source, group.level, subclass);
    cells.set(
      entryKey(ref),
      rows.map((row) => ({ key: row.resource_key, value: row.value })),
    );
  }
  return cells;
}

export function resolveCharacterCatalog(
  dataDir: string,
  homebrewDb: HomebrewDb,
  definition: CharacterDefinition,
): CharacterCatalog {
  const hitDice = new Map<string, HitDie>();
  const spellcastingAbilities = new Map<string, Ability>();
  const casterTables = new Map<string, CasterTable>();
  for (const { class: ref } of definition.levels) {
    const key = entryKey(ref);
    if (hitDice.has(key)) continue;
    const cited = asHomebrewIdRef(homebrewDb, ref, definition.edition);
    const facts = classFacts(dataDir, homebrewDb, cited);
    if (!facts) throw new UnresolvedReference(`No class ${describe(ref)}`);
    if (!isHitDie(facts.hitDie)) {
      throw new UnresolvedReference(`Class ${describe(ref)} has a d${facts.hitDie} hit die`);
    }
    hitDice.set(key, facts.hitDie);
    const ability = castingAbility(dataDir, definition, cited, facts.json);
    if (!ability) continue;
    spellcastingAbilities.set(key, ability);
    const table = casterTable(dataDir, definition, cited, facts.json);
    if (table) casterTables.set(key, table);
  }

  const json = raceJson(dataDir, homebrewDb, definition);
  if (json === undefined)
    throw new UnresolvedReference(`No race ${describe(definition.subrace ?? definition.race)}`);
  const race = parseJson(raceTraitsSchema, json);
  if (!race)
    throw new UnresolvedReference(
      `Race ${describe(definition.subrace ?? definition.race)} states no size or speed`,
    );

  const skills: SkillTrait[] = [
    ...listSkills(dataDir, definition.edition).flatMap((row) =>
      isAbility(row.ability)
        ? [{ ref: { name: row.name, source: row.source }, ability: row.ability }]
        : [],
    ),
    ...homebrewSkills(homebrewDb, definition),
  ];

  const items = resolveItemRows(dataDir, homebrewDb, definition.inventory);
  return {
    hitDice,
    weaponMasteryKinds: weaponMasteryKinds(dataDir, definition),
    classResources: classResources(dataDir, homebrewDb, definition),
    spellcastingAbilities,
    casterTables,
    skills,
    sizes: race.sizes,
    speed: race.speed,
    armor: armorTraits(definition, items),
    weights: itemWeights(definition.inventory, items),
    weapons: weaponTraits(dataDir, definition, items),
    raceDefenses: raceDefenses(json),
    raceSenses: raceSenses(json),
    itemSenses: itemSenses(definition, items),
    itemSkills: itemSkills(definition, items),
    itemDefenses: itemDefenses(definition, items),
    itemAbilities: itemAbilities(definition, items),
    itemBonuses: itemBonuses(definition, items),
    itemAdvantages: itemAdvantages(definition, items),
    armorBurdens: armorBurdens(definition, items),
    featGrants: featGrants(dataDir, homebrewDb, definition),
    homebrewFeatures: homebrewFeatures(homebrewDb, definition),
    homebrewGranted: homebrewGranted(homebrewDb, definition, json),
    homebrewEffects: homebrewEffects(homebrewDb),
    ammunition: ammunition(definition, items),
    containers: containers(definition, items),
  };
}
