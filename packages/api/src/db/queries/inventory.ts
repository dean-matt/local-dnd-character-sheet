/**
 * Resolves the items one definition's inventory lists, reading `content.db` for a catalog
 * reference, expanding a magic variant against its base item, and reading `homebrew.db`
 * for a homebrew one. A reference nothing answers stays in the list, marked unresolved,
 * for the reason `features.ts` gives.
 */
import {
  abilityGrantSchema,
  armorTraitSchema,
  type CharacterInventory,
  itemBonusSchema,
  itemCharges,
  itemEffect,
  itemEntries,
  type SheetItem,
  weaponTraitSchema,
} from "@dnd/catalog";
import {
  type Ability,
  type AbilityGrant,
  abilityScore,
  type CharacterDefinition,
  classResourcePools,
  consumableEffect,
  displayName,
  itemKey,
  pickedGrant,
} from "@dnd/character";
import {
  ABILITIES,
  type Edition,
  type MagicItemValue,
  magicItemValue,
  spellScrollValue,
} from "@dnd/rules";
import { classResources } from "./class-resources.ts";
import { getHomebrewItem, type HomebrewDb } from "./homebrew.ts";
import { getExpandedItem } from "./item-variant.ts";
import { getItems, getItemTypeNames } from "./items.ts";

type InventoryEntry = CharacterDefinition["inventory"][number];

export type ItemFacts = {
  name: string;
  edition: Edition;
  rarity: string | null;
  requiresAttunement: boolean;
  json: Record<string, unknown>;
};

/** One row per entry, in order, `undefined` where nothing answers the reference. */
export function resolveItemRows(
  dataDir: string,
  homebrewDb: HomebrewDb,
  inventory: readonly InventoryEntry[],
): (ItemFacts | undefined)[] {
  const plain = inventory.flatMap(({ ref, variant }) =>
    "homebrewId" in ref || variant ? [] : [ref],
  );
  const plainRows = getItems(dataDir, plain).values();
  return inventory.map(({ ref, variant, variantOverride }) => {
    if ("homebrewId" in ref) {
      const row = getHomebrewItem(homebrewDb, ref.homebrewId);
      return (
        row && {
          name: row.name,
          edition: row.edition,
          rarity: row.rarity,
          requiresAttunement: row.requiresAttunement,
          json: row.json as Record<string, unknown>,
        }
      );
    }
    // A variant its base item refuses is null, and the sheet lists it as not found.
    const row =
      (variant
        ? getExpandedItem(dataDir, ref, variant, variantOverride !== undefined)
        : plainRows.next().value) ?? undefined;
    return (
      row && {
        name: row.name,
        edition: row.edition,
        rarity: row.rarity,
        requiresAttunement: row.requires_attunement === 1,
        json: JSON.parse(row.json) as Record<string, unknown>,
      }
    );
  });
}

const weightOf = (row: ItemFacts): number | null => {
  const { weight } = row.json;
  return typeof weight === "number" && weight >= 0 ? weight : null;
};

/**
 * `carriedWeight`'s map. An unresolved entry weighs nothing rather than being left out
 * for `carriedWeight` to refuse: the inventory read lists it as not found, so the zero
 * shows on the sheet instead of hiding in the sum.
 */
export function itemWeights(
  inventory: readonly InventoryEntry[],
  rows: readonly (ItemFacts | undefined)[],
): Map<string, number | null> {
  return new Map(
    inventory.map((entry, index) => {
      const row = rows[index];
      return [itemKey(entry), row ? weightOf(row) : null];
    }),
  );
}

const typeOf = (row: ItemFacts): string | undefined => {
  const { type } = row.json;
  return typeof type === "string" && type ? type : undefined;
};

const priceOf = (row: ItemFacts): number | null => {
  const { value } = row.json;
  return typeof value === "number" && value >= 0 ? value : null;
};

/** A 2024 scroll names its spell level `(Cantrip)` or `(Level 3)`. */
const SCROLL_LEVEL = /^Spell Scroll \((?:(Cantrip)|Level (\d))\)$/;

/**
 * The rarity table's price for an item that prints none. A potion or a scroll is a
 * consumable, except a 2024 Spell Scroll, which prices by its spell level instead.
 */
function estimateOf(row: ItemFacts): MagicItemValue | null {
  if (priceOf(row) !== null || !row.rarity) return null;
  const abbreviation = typeOf(row)?.split("|")[0];
  const scroll = SCROLL_LEVEL.exec(row.name);
  if (row.edition === "one" && scroll) return spellScrollValue(scroll[1] ? 0 : Number(scroll[2]));
  return magicItemValue(row.rarity, row.edition, abbreviation === "P" || abbreviation === "SC");
}

/** The category and die a row prints, and what the weapon adds to its own attack and damage. */
function weaponFacts(row: ItemFacts): Extract<SheetItem, { resolved: true }>["weapon"] {
  const weapon = weaponTraitSchema.safeParse(row.json).data;
  return weapon ? { category: weapon.category, damage: weapon.damage, bonus: weapon.bonus } : null;
}

const worn = (entry: InventoryEntry, row: ItemFacts) =>
  entry.equipped && (entry.attuned || !row.requiresAttunement);

/** What the item does to scores with the entry's picks applied, undefined where it does nothing. */
function scoreGrant(entry: InventoryEntry, row: ItemFacts): AbilityGrant | undefined {
  const grant = abilityGrantSchema.safeParse(row.json).data;
  return grant && pickedGrant({ ...grant, name: row.name }, entry.abilityPicks);
}

/**
 * Each score the definition and every worn item's bonuses reach, before any item sets one:
 * the score a set score must beat to change anything.
 */
function unsetScores(
  definition: CharacterDefinition,
  rows: readonly (ItemFacts | undefined)[],
): Record<Ability, number> {
  const raises = definition.inventory.flatMap((entry, index) => {
    const row = rows[index];
    const grant = row && worn(entry, row) ? scoreGrant(entry, row) : undefined;
    return grant ? [{ ...grant, static: {} }] : [];
  });
  return Object.fromEntries(
    ABILITIES.map((ability) => [ability, abilityScore(definition, ability, raises)]),
  ) as Record<Ability, number>;
}

type Resource = Extract<SheetItem, { resolved: true }>["grants"]["resource"];

/**
 * What the item adds to a class resource's maximum, as `classResourcePools` adds it: null
 * unless the wearer has the class and its table prints the pool at their level. Reads the
 * class tables only once an item names a resource.
 */
function resourceOf(
  dataDir: string,
  homebrewDb: HomebrewDb,
  definition: CharacterDefinition,
): (row: ItemFacts) => Resource {
  let cells: ReturnType<typeof classResources> | undefined;
  return (row) => {
    const bonus = itemBonusSchema.safeParse(row.json).data;
    if (!bonus?.resourceBonus) return null;
    cells ??= classResources(dataDir, homebrewDb, definition);
    const trait = { ...bonus, name: row.name, requiresAttunement: row.requiresAttunement };
    const pooled = classResourcePools(definition, { classResources: cells }, [trait]).some(
      ({ maximum }) => maximum?.terms.some(({ label }) => label === row.name),
    );
    return pooled
      ? { name: bonus.resourceBonus.resource, amount: bonus.resourceBonus.amount }
      : null;
  };
}

function itemGrants(
  entry: InventoryEntry,
  row: ItemFacts,
  wearer: { scores: Record<Ability, number>; resource: (row: ItemFacts) => Resource },
): Extract<SheetItem, { resolved: true }>["grants"] {
  const bonus = itemBonusSchema.safeParse(row.json).data;
  const abilities = scoreGrant(entry, row);
  const signed = bonus
    ? [
        bonus.ac,
        bonus.save,
        bonus.concentration,
        bonus.spellAttack,
        bonus.spellSaveDc,
        bonus.spellDamage,
        bonus.abilityCheck,
        bonus.proficiencyBonus,
      ]
    : [];
  return {
    bonuses: [...new Set(signed.filter((value) => value !== 0))].sort((a, b) => a - b),
    abilities: {
      static: Object.fromEntries(
        ABILITIES.flatMap((ability) => {
          const score = abilities?.static[ability];
          return score !== undefined && score > wearer.scores[ability] ? [[ability, score]] : [];
        }),
      ),
      bonus: abilities?.bonus ?? {},
    },
    critThreshold: bonus?.critThreshold ?? null,
    resource: wearer.resource(row),
    speed: bonus?.speed !== undefined,
  };
}

function itemOffers(row: ItemFacts): Extract<SheetItem, { resolved: true }>["offers"] {
  const choose = abilityGrantSchema.safeParse(row.json).data?.choose;
  const bonus = itemBonusSchema.safeParse(row.json).data;
  return {
    abilities: choose ? { from: choose.from, count: choose.count } : null,
    proficiency: bonus?.grantsProficiency ?? false,
    language: bonus?.grantsLanguage ?? false,
  };
}

const OVERRIDE_REASONS = {
  requirements: "This base item does not meet the variant's requirements.",
} satisfies Record<Exclude<NonNullable<InventoryEntry["variantOverride"]>, string>["code"], string>;

/** What drinking the row does to the drinker, where the sheet records an effect it applies. */
function effectOf(row: ItemFacts) {
  const { source } = row.json;
  const kind = consumableEffect({
    name: row.name,
    source: typeof source === "string" ? source : undefined,
  });
  const effect = kind === "heal" || kind === "tempHp" ? itemEffect(row.json, kind) : null;
  return effect ? { effect } : {};
}

function sheetItem(
  entry: InventoryEntry,
  row: ItemFacts | undefined,
  typeNames: ReadonlyMap<string, string>,
  wearer: Parameters<typeof itemGrants>[2],
): SheetItem {
  const { ref, variant, variantOverride, quantity, carried, equipped, attuned, id, chargesMax } =
    entry;
  const flags = { quantity, carried, equipped, attuned };
  if (!row) {
    return {
      resolved: false,
      name: displayName(ref),
      ...(id && { id }),
      ...("homebrewId" in ref ? { homebrewId: ref.homebrewId } : { source: ref.source }),
      ...flags,
      ...(variant && { variant }),
    };
  }
  const source = row.json.source;
  const type = typeOf(row);
  const abbreviation = type?.split("|")[0];
  return {
    resolved: true,
    name: row.name,
    ...(id && { id }),
    ...("homebrewId" in ref && { homebrewId: ref.homebrewId }),
    ...(!("homebrewId" in ref) && typeof source === "string" && { source }),
    ...flags,
    type: type && abbreviation ? { abbreviation, name: typeNames.get(type) ?? null } : null,
    rarity: row.rarity,
    requiresAttunement: row.requiresAttunement,
    weight: weightOf(row),
    value: priceOf(row),
    estimate: estimateOf(row),
    weapon: weaponFacts(row),
    armor: armorTraitSchema.safeParse(row.json).data ?? null,
    offers: itemOffers(row),
    grants: itemGrants(entry, row, wearer),
    charges: itemCharges(row.json, chargesMax),
    ...effectOf(row),
    entries: itemEntries(row.json),
    ...(variantOverride && {
      overridden:
        typeof variantOverride === "string"
          ? variantOverride
          : `${displayName(ref)} cannot take ${variant?.name}. ${OVERRIDE_REASONS[variantOverride.code]}`,
    }),
  };
}

export function resolveCharacterInventory(
  dataDir: string,
  homebrewDb: HomebrewDb,
  definition: CharacterDefinition,
): CharacterInventory {
  const rows = resolveItemRows(dataDir, homebrewDb, definition.inventory);
  const types = new Set(rows.flatMap((row) => (row ? (typeOf(row) ?? []) : [])));
  const typeNames = getItemTypeNames(dataDir, [...types]);
  const wearer = {
    scores: unsetScores(definition, rows),
    resource: resourceOf(dataDir, homebrewDb, definition),
  };
  return {
    items: definition.inventory.map((entry, index) =>
      sheetItem(entry, rows[index], typeNames, wearer),
    ),
  };
}
