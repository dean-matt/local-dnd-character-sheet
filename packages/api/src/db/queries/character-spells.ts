/**
 * Resolves the spells one definition lists, reading `content.db` for a catalog reference
 * and `homebrew.db` for a homebrew one. A reference nothing answers stays in the list,
 * marked unresolved, for the reason `features.ts` gives.
 */
import {
  attachedSpellCasts,
  attachedSpellsByDeityAlignmentSchema,
  type CharacterSpells,
  deityAlignmentCode,
  entriesSchema,
  grantedSpellCosts,
  grantedSpellKey,
  grantedSpellUses,
  type ItemCast,
  type ItemCastSpend,
  type ItemSpellCast,
  itemCharges,
  itemSpellDc,
  itemUpcastCharges,
  type SheetSpell,
  spellCastingFacts,
  spellEffectSchema,
} from "@dnd/catalog";
import {
  type CharacterDefinition,
  type ContentRef,
  catalogRef,
  classLevels,
  displayName,
  type EntryRef,
  entryKey,
  featureUsesKey,
  learnedSpells,
  raceSpellCasts,
  spellBlockKey,
  spellGrantRecord,
} from "@dnd/character";
import { ABILITIES, ABILITY_LABEL } from "@dnd/rules";
import type { ZodType } from "zod";
import { getCatalogRow } from "./catalog-row.ts";
import { homebrewEffects } from "./derived.ts";
import { getUses } from "./feats.ts";
import { getHomebrewSpell, type HomebrewDb } from "./homebrew.ts";
import { resolveItemRows } from "./inventory.ts";
import {
  type SpellRow as CatalogSpellRow,
  findSpells,
  type Grantor,
  getGrantedSpells,
  getGrantorJson,
  getSpells,
} from "./spells.ts";

type SpellEntry = CharacterDefinition["spells"][number];
type Effects = ReturnType<typeof homebrewEffects>;

type SpellRowFacts = {
  level: number;
  school: string;
  concentration: boolean;
  ritual: boolean;
  json: Record<string, unknown>;
};

const pick = <T>(schema: ZodType<T>, value: unknown): T | undefined => {
  const parsed = schema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
};

const DAMAGE_TAG = /\{@damage ([^|}]+)/;
const SCALE_TAG = /\{@scaledamage ([^|}]+)\|[^|}]*\|([^|}]+)\}/;

const DICE_TAG = /\{@dice (\d+d\d+(?: ?\+ ?\d+)?)\}/;
const SCALE_DICE_TAG = /\{@scaledice (\d+(?:d\d+)?)\|[^|}]*\|([^|}]+)\}/;
const FLAT_HEALING = /(?:regain|restoring) (\d+) (?:\{@variantrule )?hit points/i;
const FLAT_HEALING_STEP = /healing increases by (\d+) for each/;

const BEAM_COUNTS = ["two", "three", "four", "five", "six"];
const BEAMS = /\b(two|three|four|five|six) beams? at (?:level )?(\d+)/g;

/** A cantrip's "two beams at 5th level" and "three beams at level 11", counted from the printed text. */
function beamTiers(json: Record<string, unknown>) {
  const text = JSON.stringify([json.entries, json.entriesHigherLevel]);
  return [...text.matchAll(BEAMS)]
    .map(([, word = "", level = ""]) => ({
      level: Number(level),
      count: BEAM_COUNTS.indexOf(word) + 2,
    }))
    .sort((a, b) => a.level - b.level);
}

/** Upstream's `savingThrow` as abilities, dropping a name that is none. */
function savesOf(json: Record<string, unknown>) {
  const named = pick(spellEffectSchema.shape.savingThrow, json.savingThrow) ?? [];
  const saves = ABILITIES.filter((ability) => named.includes(ABILITY_LABEL[ability].toLowerCase()));
  return saves.length > 0 ? { saves } : {};
}

/**
 * Scans the serialized text, whose key order is the order the entries print in. The upcast
 * step counts only where it scales the first roll, since a spell with two damage rolls
 * upcasts the other.
 */
function damageFacts(json: Record<string, unknown>) {
  const dice = DAMAGE_TAG.exec(JSON.stringify(json.entries ?? []))?.[1]?.trim();
  const scale = SCALE_TAG.exec(JSON.stringify(json.entriesHigherLevel ?? []));
  const upcast = scale?.[1]?.trim() === dice ? scale?.[2]?.trim() : undefined;
  const scaling = pick(spellEffectSchema.shape.scalingLevelDice, json.scalingLevelDice)?.scaling;
  const tiers = Object.entries(scaling ?? {})
    .map(([level, tier]) => ({ level: Number(level), dice: tier }))
    .filter(({ level }) => Number.isInteger(level) && level >= 1)
    .sort((a, b) => a.level - b.level);
  const beams = beamTiers(json);
  return {
    ...(dice && { damageDice: dice }),
    ...(beams.length > 0 && { beamTiers: beams }),
    damageTypes: pick(spellEffectSchema.shape.damageInflict, json.damageInflict),
    ...(pick(spellEffectSchema.shape.spellAttack, json.spellAttack) && { attack: true as const }),
    ...savesOf(json),
    ...(tiers.length > 0 && { damageTiers: tiers }),
    ...(upcast && { damageUpcast: upcast }),
  };
}

/**
 * The roll of a spell upstream tags `HL`, read as `damageFacts` reads damage: its first
 * `{@dice}`, or a flat amount such as Heal's 70 where it prints none.
 */
export function healingFacts(json: Record<string, unknown>) {
  if (!(Array.isArray(json.miscTags) && json.miscTags.includes("HL"))) return {};
  const text = JSON.stringify(json.entries ?? []);
  const dice = (DICE_TAG.exec(text)?.[1] ?? FLAT_HEALING.exec(text)?.[1])?.replaceAll(" ", "");
  if (!dice) return {};
  const higher = JSON.stringify(json.entriesHigherLevel ?? []);
  const scale = SCALE_DICE_TAG.exec(higher);
  const step = /d/.test(dice) ? undefined : FLAT_HEALING_STEP.exec(higher)?.[1];
  const upcast = scale?.[1] === dice ? scale[2]?.trim() : step;
  return {
    healingDice: dice,
    ...(upcast && { healingUpcast: upcast }),
    ...(/spellcasting ability modifier/.test(text) && { healingModifier: true as const }),
  };
}

const TEMP_HP_AMOUNT =
  /\{@dice ([^}|]+)\}[^.]{0,40}temporary hit points|gains? (\d+) (?:\{@variantrule )?temporary hit points/i;
const TEMP_HP_STEP =
  /(\d+) additional (?:\{@variantrule )?temporary hit points|temporary hit points[^.]{0,60}?increase by (\d+) for each/i;

/** The amount and per-slot-level step of a spell upstream tags `THP`, read from its printed text. */
export function tempHpFacts(json: Record<string, unknown>) {
  if (!(Array.isArray(json.miscTags) && json.miscTags.includes("THP"))) return {};
  const amount = TEMP_HP_AMOUNT.exec(JSON.stringify(json.entries ?? []));
  const dice = (amount?.[1] ?? amount?.[2])?.replaceAll(" ", "");
  if (!dice) return {};
  const step = TEMP_HP_STEP.exec(JSON.stringify(json.entriesHigherLevel ?? []));
  const upcast = step?.[1] ?? step?.[2];
  return { tempHpDice: dice, ...(upcast && { tempHpUpcast: upcast }) };
}

type SpellRow = SpellRowFacts & { name: string };

function homebrewFacts(homebrewDb: HomebrewDb, id: string): SpellRow | undefined {
  const row = getHomebrewSpell(homebrewDb, id);
  return row && { ...row, json: row.json as Record<string, unknown> };
}

const catalogFacts = (row: CatalogSpellRow): SpellRow => ({
  ...row,
  concentration: row.concentration === 1,
  ritual: row.ritual === 1,
  json: JSON.parse(row.json) as Record<string, unknown>,
});

/** Every catalog row read over one connection, since a caster can list dozens. */
function rowFacts(
  dataDir: string,
  homebrewDb: HomebrewDb,
  entries: readonly SpellEntry[],
): (SpellRow | undefined)[] {
  const catalogRefs = entries.flatMap(({ ref }) => ("homebrewId" in ref ? [] : [ref]));
  const catalogRows = getSpells(dataDir, catalogRefs).values();
  return entries.map(({ ref }) => {
    if ("homebrewId" in ref) return homebrewFacts(homebrewDb, ref.homebrewId);
    const row = catalogRows.next().value;
    return row && catalogFacts(row);
  });
}

type Cost = NonNullable<SheetSpell["cost"]>;
type Uses = NonNullable<SheetSpell["uses"]>;

/** What the sheet says of a spell beyond its definition entry. */
type Grant = {
  fromItem?: string;
  itemCasts?: ItemCast[];
  fromGrantor?: string;
  cost?: Cost;
  uses?: Uses;
};

function sheetSpell(entry: SpellEntry, row: SpellRow | undefined, grant: Grant = {}) {
  const { ref, prepared, granted, origin, pickedFor } = entry;
  const fields = {
    name: row?.name ?? displayName(ref),
    ...("homebrewId" in ref ? { homebrewId: ref.homebrewId } : { source: ref.source }),
    prepared,
    ...(granted && { granted }),
    ...grant,
    ...(origin && { origin }),
    ...(pickedFor && {
      pickedFor:
        pickedFor.kind === "classFeature"
          ? { kind: pickedFor.kind, ref: pickedFor.ref, level: pickedFor.level }
          : pickedFor,
    }),
  };
  if (!row) return { resolved: false as const, ...fields };
  return {
    resolved: true as const,
    ...fields,
    level: row.level,
    school: row.school,
    concentration: row.concentration,
    ritual: row.ritual,
    ...spellCastingFacts(row.json),
    ...damageFacts(row.json),
    ...healingFacts(row.json),
    ...tempHpFacts(row.json),
    // Upstream keeps the upcast rule apart, and dropping it makes the text read complete.
    entries: [
      ...(pick(entriesSchema, row.json.entries) ?? []),
      ...(pick(spellEffectSchema.shape.entriesHigherLevel, row.json.entriesHigherLevel) ?? []),
    ],
  };
}

type GrantedSpell = { row: CatalogSpellRow; grantor: string; cost?: Cost; uses?: Uses };

/** A catalog row the definition holds as a grantor, with the block chosen for it; none for homebrew. */
function grantorOf(
  definition: CharacterDefinition,
  kind: Grantor["kind"],
  ref: EntryRef | undefined,
  parent?: { class: ContentRef } | { race: ContentRef },
): Grantor | undefined {
  const found = catalogRef(ref);
  if (!found) return undefined;
  const key = spellBlockKey({ kind, ref: found, ...parent });
  const block = definition.spellBlocks.find((choice) => spellBlockKey(choice.grantor) === key);
  const parentRef = parent && ("class" in parent ? parent.class : parent.race);
  return {
    kind,
    ...found,
    ...(parentRef && { parent: parentRef }),
    ...(block && { block: block.block }),
  };
}

const OWN_USES_TABLES = { feat: "feats", optionalFeature: "optional_features" } as const;

/**
 * The uses a feat or optional feature counts itself, which its feature card shows, so a cast of
 * the one spell it gives spends them rather than a count beside them: the count the sheet
 * records, else the one the build read from its text.
 */
function ownUses(
  dataDir: string,
  grantor: Grantor,
  recorded: ReturnType<typeof spellGrantRecord>["uses"],
): Uses | undefined {
  if (grantor.kind !== "feat" && grantor.kind !== "optionalFeature") return undefined;
  const key = featureUsesKey([grantor.kind, grantor.source], grantor.name);
  if (recorded) return { key, ...recorded };
  const row = getUses(dataDir, OWN_USES_TABLES[grantor.kind], grantor.name, grantor.source);
  return row?.uses && row.uses_reset ? { key, count: row.uses, reset: row.uses_reset } : undefined;
}

/** The count a race trait records for the leveled spells its race or subrace lists, which upstream omits. */
function raceCasts(grantor: Grantor) {
  if (grantor.kind === "race") return raceSpellCasts(grantor);
  return grantor.kind === "subrace" && grantor.parent
    ? raceSpellCasts(grantor.parent, grantor)
    : undefined;
}

/**
 * The casts a grantor limits each spell to, by the spell's key and name: a count of its own, or
 * the feature's where the feature counts uses and gives one spell. A feat or optional feature
 * records a cast with the pact slot, or at will, which no count limits.
 */
function grantedUses(dataDir: string, effects: Effects, grantor: Grantor, json: unknown) {
  const record =
    grantor.kind === "feat" || grantor.kind === "optionalFeature"
      ? spellGrantRecord({ name: grantor.name, source: grantor.source }, effects)
      : {};
  const casts = record.casting === "atWill" ? new Map() : grantedSpellUses(json, grantor.block);
  const own = casts.size === 1 ? ownUses(dataDir, grantor, record.uses) : undefined;
  const traitCasts = raceCasts(grantor);
  return (spellKey: string, name: string, level: number): Uses | undefined => {
    const cast = casts.get(spellKey) ?? (level > 0 ? traitCasts : undefined);
    if (!cast) return undefined;
    const key = featureUsesKey(["spell", grantor.kind, grantor.source, grantor.name], name);
    return { ...(own ?? { key, ...cast }), ...(record.casting === "slot" && { slot: true }) };
  };
}

/**
 * The spells each grantor gives outright by its level, by `entryKey`, each once under the
 * first grantor that gives it, named by its label, with what casting it costs and the casts
 * without a slot it allows. A grantor offering alternative blocks gives its chosen block's.
 */
function grantedSpells(
  dataDir: string,
  effects: Effects,
  grantors: readonly { grantor: Grantor; level: number; label: string }[],
): Map<string, GrantedSpell> {
  const found = new Map<string, GrantedSpell>();
  for (const { grantor, level, label } of grantors) {
    const json = getGrantorJson(dataDir, grantor);
    const costs = grantedSpellCosts(json, grantor.block);
    const usesOf = grantedUses(dataDir, effects, grantor, json);
    const refs = getGrantedSpells(dataDir, grantor, level).spells;
    for (const row of getSpells(dataDir, refs)) {
      if (!row || found.has(entryKey(row))) continue;
      const spellKey = grantedSpellKey(`${row.name}|${row.source}`);
      const cost = costs.get(spellKey);
      const uses = usesOf(spellKey, row.name, row.level);
      found.set(entryKey(row), {
        row,
        grantor: label,
        ...(cost && { cost }),
        ...(uses && { uses }),
      });
    }
  }
  return found;
}

/** Each catalog subclass the character holds, read at its class's level. */
function subclassGrantors(definition: CharacterDefinition) {
  return classLevels(definition).flatMap((group) => {
    const cls = catalogRef(group.class);
    const grantor = cls && grantorOf(definition, "subclass", group.subclass, { class: cls });
    return grantor ? [{ grantor, level: group.level, label: grantor.name }] : [];
  });
}

/**
 * The race or its subrace, the background, the feats and the optional features, each read at
 * the character's level, so a race's spell arrives at the level that grants it.
 */
function featureGrantors(definition: CharacterDefinition) {
  const level = Math.max(1, definition.levels.length);
  const race = catalogRef(definition.race);
  const subrace = race && grantorOf(definition, "subrace", definition.subrace, { race });
  const grantors = [
    // A subrace's grants already hold its race's.
    subrace ?? grantorOf(definition, "race", definition.race),
    grantorOf(definition, "background", definition.background),
    ...definition.feats.map(({ ref }) => grantorOf(definition, "feat", ref)),
    ...definition.optionalFeatures.map(({ ref }) => grantorOf(definition, "optionalFeature", ref)),
  ];
  return grantors.flatMap((grantor) => (grantor ? [{ grantor, level, label: grantor.name }] : []));
}

/** The spells a held feature teaches by name, which no grantor's `additionalSpells` lists. */
function learnedBy(dataDir: string, definition: CharacterDefinition): Map<string, GrantedSpell> {
  const learned = learnedSpells(definition);
  const rows = findSpells(
    dataDir,
    definition.edition,
    learned.map(({ spell }) => ({ name: spell })),
  );
  const found = new Map<string, GrantedSpell>();
  learned.forEach(({ feature, casts }, index) => {
    const row = rows[index];
    if (!row || found.has(entryKey(row))) return;
    const key = featureUsesKey(["spell", "learned", feature], row.name);
    found.set(entryKey(row), {
      row,
      grantor: feature,
      ...(casts && row.level > 0 && { uses: { key, ...casts } }),
    });
  });
  return found;
}

/** The spells each catalog class gives outright by its level, by `entryKey`. */
function classSpellKeys(dataDir: string, definition: CharacterDefinition): Set<string> {
  return new Set(
    classLevels(definition).flatMap((group) => {
      const grantor = grantorOf(definition, "class", group.class);
      return grantor ? getGrantedSpells(dataDir, grantor, group.level).spells.map(entryKey) : [];
    }),
  );
}

type AttachedSpell = { row: CatalogSpellRow; items: string[]; casts: ItemCast[] };

/**
 * The spells equipped items let the character cast, by `entryKey` in inventory order, each with
 * the items that attach it and every way they cast it. An item may add spells by the alignment
 * of the character's deity row; a character with no deity, or an unknown one, gets none. An
 * item that waits on attunement adds none until attuned. A name no row answers is left out: no
 * definition entry holds it, so the sheet has nothing to repair.
 */
function attachedSpells(
  dataDir: string,
  homebrewDb: HomebrewDb,
  definition: CharacterDefinition,
): Map<string, AttachedSpell> {
  const rows = resolveItemRows(dataDir, homebrewDb, definition.inventory);
  let deityCode: string | undefined | null = null;
  const deityAlignment = () => {
    if (deityCode !== null) return deityCode;
    const { deity } = definition;
    const row = deity && getCatalogRow(dataDir, "deity", deity.name, deity.source, deity.pantheon);
    deityCode = row ? deityAlignmentCode(JSON.parse(row.json)) : undefined;
    return deityCode;
  };
  const attached = definition.inventory.flatMap((entry, index) => {
    const row = rows[index];
    if (!row || !entry.equipped || (row.requiresAttunement && !entry.attuned)) return [];
    const byAlignment = attachedSpellsByDeityAlignmentSchema.safeParse(row.json).data;
    const code = byAlignment && deityAlignment();
    const casts: ItemSpellCast[] = [
      ...attachedSpellCasts(row.json),
      ...((code && byAlignment[code]) || []).map((spell) => ({
        ...spell,
        spend: { kind: "free" as const },
      })),
    ];
    const max = itemCharges(row.json, entry.chargesMax)?.max;
    const dc = itemSpellDc(row.json);
    const upcast = itemUpcastCharges(row.json);
    return casts.map((cast) => ({ item: row.name, index, id: entry.id, max, dc, upcast, cast }));
  });
  const found = findSpells(
    dataDir,
    definition.edition,
    attached.map(({ cast: { name, source } }) => ({ name, ...(source && { source }) })),
  );
  const byKey = new Map<string, AttachedSpell>();
  attached.forEach(({ item, index, id, max, dc, upcast, cast }, at) => {
    const row = found[at];
    if (!row) return;
    const key = entryKey(row);
    const listed = byKey.get(key) ?? { row, items: [], casts: [] };
    byKey.set(key, listed);
    if (!listed.items.includes(item)) listed.items.push(item);
    const level = cast.level ?? row.level;
    listed.casts.push({
      item,
      entry: index,
      ...(id && { id }),
      level,
      ...(dc !== undefined && { dc }),
      spend: spendOf(cast.spend, max, level, upcast),
    });
  });
  return byKey;
}

/**
 * The spend a cast records: charges the item counts, with the extra ones its text lets raise the
 * level to the cap it prints or the charges it holds and level 9; charges it does not count are free.
 */
function spendOf(
  spend: ItemCastSpend,
  max: number | undefined,
  level: number,
  upcast: { cap: number | null } | undefined,
): ItemCast["spend"] {
  if (spend.kind === "uses") return spend;
  if (spend.kind !== "charges" || spend.cost <= 0 || max === undefined) return { kind: "free" };
  const extra = Math.min((upcast?.cap ?? max) - spend.cost, max - spend.cost, 9 - level);
  return { kind: "charges", cost: spend.cost, max, ...(upcast && extra > 0 && { extra }) };
}

/** The casts items offer of a spell the character picked, which ride on its first entry since no row of their own lists it. */
function pickedItemCasts(
  byItem: Map<string, AttachedSpell>,
  taken: Set<string>,
  key: string,
  picked: boolean,
) {
  const casts = picked && !taken.has(key) ? byItem.get(key)?.casts : undefined;
  if (casts) taken.add(key);
  return casts;
}

/** The rows an item's spells list, leaving out each spell the definition picked, which carries the item's casts itself. */
function itemSpellRows(definition: CharacterDefinition, byItem: Map<string, AttachedSpell>) {
  const picked = new Set(
    definition.spells.flatMap(({ ref, granted }) =>
      !granted && "source" in ref ? [entryKey(ref)] : [],
    ),
  );
  return [...byItem].flatMap(([key, { row, items, casts }]) =>
    picked.has(key)
      ? []
      : [
          sheetSpell(
            { ref: { name: row.name, source: row.source }, prepared: true, granted: true },
            catalogFacts(row),
            { fromItem: items.join(", "), itemCasts: casts },
          ),
        ],
  );
}

/**
 * The definition's spells in order, then those its subclasses give that it does not list,
 * then those its race or subrace, background, feats and optional features give that it does
 * not list, then its equipped items'. An entry does not record its grantor, so a granted
 * entry a subclass gives is that subclass's, carrying its cost, unless another row gives the
 * spell too: a Tiefling Shadow Monk's free Darkness stays free, and Way of Shadow's costed
 * Darkness lists beside it. An item's spell folds into an entry the character picked, and
 * lists beside every granted one, so the sheet always cites the item.
 */
export function resolveCharacterSpells(
  dataDir: string,
  homebrewDb: HomebrewDb,
  definition: CharacterDefinition,
): CharacterSpells {
  const rows = rowFacts(dataDir, homebrewDb, definition.spells);
  const effects = homebrewEffects(homebrewDb);
  const bySubclass = grantedSpells(dataDir, effects, subclassGrantors(definition));
  const byFeature = new Map([
    ...learnedBy(dataDir, definition),
    ...grantedSpells(dataDir, effects, featureGrantors(definition)),
  ]);
  const elsewhere =
    bySubclass.size > 0
      ? new Set([...classSpellKeys(dataDir, definition), ...byFeature.keys()])
      : new Set<string>();
  const byItem = attachedSpells(dataDir, homebrewDb, definition);
  const defined = new Set<string>();
  const listed = new Set<string>();
  const itemCast = new Set<string>();
  const spells: SheetSpell[] = definition.spells.map((entry, index) => {
    if ("homebrewId" in entry.ref) return sheetSpell(entry, rows[index]);
    const key = entryKey(entry.ref);
    defined.add(key);
    const given = entry.granted ? bySubclass.get(key) : undefined;
    const subclassOwn = given && !elsewhere.has(key);
    if (!given || subclassOwn) listed.add(key);
    const uses = (bySubclass.get(key) ?? byFeature.get(key))?.uses;
    const itemCasts = pickedItemCasts(byItem, itemCast, key, !entry.granted);
    return sheetSpell(entry, rows[index], {
      ...(subclassOwn && given.cost && { cost: given.cost }),
      ...(uses && { uses }),
      ...(itemCasts && { itemCasts }),
    });
  });
  const fromItems = itemSpellRows(definition, byItem);
  const unlisted = (found: Map<string, GrantedSpell>, skip: ReadonlySet<string>) =>
    [...found].flatMap(([key, { row, grantor, cost, uses }]) => {
      if (skip.has(key)) return [];
      const ref = { name: row.name, source: row.source };
      return [
        sheetSpell({ ref, prepared: true, granted: true }, catalogFacts(row), {
          fromGrantor: grantor,
          ...(cost && { cost }),
          ...(uses && { uses }),
        }),
      ];
    });
  return {
    spells: [
      ...spells,
      ...unlisted(bySubclass, listed),
      ...unlisted(byFeature, defined),
      ...fromItems,
    ],
  };
}
