/**
 * An item row's `json`, in the shape `vendor/5etools/data/items.json` writes it. Models
 * the fields the content loader (`packages/content/src/load/items.ts`) and a renderer
 * read off an entry; everything else upstream carries — weight, value, damage dice, and
 * every field specific to one item `type` — passes through unparsed. `armorTraitSchema`
 * and `weaponTraitSchema` read armor class, damage and attack off the same entry.
 *
 * Passthrough rather than strict, departing from the schemas in `packages/character`:
 * a character definition is read, edited field by field and written back whole, so an
 * open object silently drops an edit on save. An item entry carries no such risk.
 * `packages/character` only ever *references* a homebrew row by id, and the homebrew
 * editor holds the entry it was given rather than a parsed copy, writing every field it
 * shows no control for back as it found it, bar a weapon's or armor's own on a type
 * change. A strict schema would instead reject an item pasted straight out of a
 * 5etools-shaped source for carrying a field this schema has not modeled yet.
 */
import { EDITIONS } from "@dnd/rules";
import { z } from "zod";
import { alignmentCode } from "./alignment.ts";
import { entriesSchema } from "./entry.ts";
import { itemAdvantageSchema } from "./item-advantage.ts";
import { senseListSchema } from "./sense.ts";

/**
 * `true`, a condition such as `"by a spellcaster"`, or `"optional"` — the shape
 * `packages/content/src/load/items.ts`'s `requiresAttunement` already reads.
 */
const reqAttuneSchema = z.union([z.boolean(), z.string().min(1)]);

export const homebrewItemSchema = z.looseObject({
  name: z.string().min(1),
  source: z.string().min(1),
  type: z.string().min(1).optional(),
  rarity: z.string().min(1).optional(),
  reqAttune: reqAttuneSchema.optional(),
  entries: entriesSchema.optional(),
  /** The advantage or disadvantage the item grants its bearer, which a catalog item states in prose. */
  advantage: z.array(itemAdvantageSchema).optional(),
  /** The senses the item grants its bearer, shaped as a feat's `senses`, which a catalog item states in prose. */
  senses: senseListSchema.optional(),
});

export type HomebrewItem = z.infer<typeof homebrewItemSchema>;

/**
 * What a caller submits to create or rename a homebrew item. `source` is never here — the
 * server always stamps `HOMEBREW_SOURCE` — and `edition` rides beside the entry rather
 * than inside it, since it is a `homebrew_items` column, not a field the 5etools shape
 * carries.
 */
export const homebrewItemInputSchema = homebrewItemSchema.omit({ source: true }).extend({
  edition: z.enum(EDITIONS),
});

export type HomebrewItemInput = z.infer<typeof homebrewItemInputSchema>;

/** A stored homebrew item, as an endpoint returns it. */
export const homebrewItemRecordSchema = z.strictObject({
  id: z.string(),
  name: z.string(),
  edition: z.enum(EDITIONS),
  type: z.string().nullable(),
  rarity: z.string().nullable(),
  requiresAttunement: z.boolean(),
  json: homebrewItemSchema,
  createdAt: z.iso.datetime(),
});

export type HomebrewItemRecord = z.infer<typeof homebrewItemRecordSchema>;

const ARMOR_CATEGORIES = { LA: "light", MA: "medium", HA: "heavy", S: "shield" } as const;

type ArmorCode = keyof typeof ARMOR_CATEGORIES;

const isArmorCode = (code: string): code is ArmorCode => Object.hasOwn(ARMOR_CATEGORIES, code);

/**
 * What an item row adds to armor class, `undefined` for one that is not armor or a
 * shield or states no `ac`. A 2024 row suffixes its type with a source — `HA|XPHB` — so
 * the code before the bar decides. `bonusAc` is a magic item's own bonus, such as
 * Dwarven Plate's `+2`, and adds to the printed `ac`.
 */
export const armorTraitSchema = z
  .looseObject({
    type: z.string().optional(),
    ac: z.int().optional(),
    bonusAc: z
      .string()
      .regex(/^[+-]\d+$/)
      .optional(),
  })
  .transform(({ type, ac, bonusAc }) => {
    const code = type?.split("|")[0] ?? "";
    if (!isArmorCode(code) || ac === undefined) return undefined;
    return { category: ARMOR_CATEGORIES[code], armorClass: ac + Number(bonusAc ?? 0) };
  });

/**
 * What worn armor costs its wearer: `stealth` is disadvantage on Stealth checks, and
 * `strength` the score below which the armor slows the wearer. Upstream writes the score
 * as a string; a homebrew row may write a number. `undefined` for a row that states neither.
 */
export const armorBurdenSchema = z
  .looseObject({
    stealth: z.literal(true).optional().catch(undefined),
    strength: z
      .union([z.int().min(1), z.string().regex(/^\d+$/).transform(Number)])
      .optional()
      .catch(undefined),
  })
  .transform(({ stealth, strength }) =>
    stealth || strength ? { stealth: stealth === true, strength } : undefined,
  );

/**
 * What an item row holds, `undefined` for one that is no container. `weightless` is a
 * Bag of Holding's flag: its contents weigh nothing to the carrier. `weight` is the
 * pounds it takes, the sum of its compartments, and `items` the most it takes of each
 * named thing, summed across compartments and keyed `name|source` lowercased as upstream
 * writes it. A capacity stated in cubic feet is dropped, since no item row states a volume.
 */
export const containerTraitSchema = z
  .looseObject({
    containerCapacity: z
      .looseObject({
        weight: z.array(z.number().min(0)).optional().catch(undefined),
        item: z
          .array(z.record(z.string(), z.int().min(0)))
          .optional()
          .catch(undefined),
        weightless: z.literal(true).optional().catch(undefined),
      })
      .optional()
      .catch(undefined),
  })
  .transform(({ containerCapacity }) => {
    if (!containerCapacity) return undefined;
    const { weight, item, weightless } = containerCapacity;
    const items: Record<string, number> = {};
    for (const compartment of item ?? []) {
      for (const [key, count] of Object.entries(compartment)) {
        items[key.toLowerCase()] = (items[key.toLowerCase()] ?? 0) + count;
      }
    }
    return {
      weightless: weightless === true,
      ...(weight && { weight: weight.reduce((sum, pounds) => sum + pounds, 0) }),
      items,
    };
  });

/**
 * What an ammunition row counts as when a weapon asks for its ammunition: the uids it
 * stands for and how many of each. A pack such as `Arrows (20)` stands for its contents,
 * and any other ammunition stands for itself, which the caller names. `undefined` for a row
 * that is not ammunition.
 */
export const ammunitionTraitSchema = z
  .looseObject({
    type: z.string().optional().catch(undefined),
    packContents: z
      .array(z.looseObject({ item: z.string().min(1), quantity: z.int().min(1) }))
      .optional()
      .catch(undefined),
  })
  .transform(({ type, packContents }) =>
    ["A", "AF"].includes(type?.split("|")[0] ?? "")
      ? {
          contents: packContents?.map(({ item, quantity }) => ({
            uid: item.toLowerCase(),
            count: quantity,
          })),
        }
      : undefined,
  );

const spellNameListSchema = z.array(z.string().min(1));

/** Every spell name under an `attachedSpells` value, whatever frequency keys group them. */
function namesIn(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(namesIn);
  if (value && typeof value === "object") return Object.values(value).flatMap(namesIn);
  return [];
}

function spellRefs(names: readonly string[]): { name: string; source?: string }[] | undefined {
  const spells = new Map<string, { name: string; source?: string }>();
  for (const written of names) {
    const [name = "", source] = (written.split("#")[0] ?? "").split("|");
    if (!name.trim()) continue;
    const spell = {
      name: name.trim().toLowerCase(),
      ...(source && { source: source.toLowerCase() }),
    };
    spells.set(`${spell.name}|${spell.source ?? ""}`, spell);
  }
  return spells.size > 0 ? [...spells.values()] : undefined;
}

/**
 * The spells an item lets its bearer cast, `undefined` for one that names none. Upstream
 * writes a bare list of names, or an object grouping them by how the item casts them —
 * `will`, `daily`, `charges`, `limited`, `rest`, `ritual`, `other` — with a spell count or
 * charge cost as the key one level down. Every group reads as the same list, since the
 * sheet lists a spell without tracking its charges; `ability`, the casting ability, is not
 * a spell. A name reads `name`, `name|source` or `name#level`, and a `#level` upcast marker
 * is dropped. A name with no source is left for the caller to resolve in the character's
 * edition.
 */
export const attachedSpellsSchema = z
  .looseObject({
    attachedSpells: z
      .union([spellNameListSchema, z.record(z.string(), z.unknown())])
      .optional()
      .catch(undefined),
  })
  .transform(({ attachedSpells }) =>
    spellRefs(
      Array.isArray(attachedSpells)
        ? attachedSpells
        : Object.entries(attachedSpells ?? {}).flatMap(([group, value]) =>
            group === "ability" ? [] : namesIn(value),
          ),
    ),
  );

/**
 * What casting one of an item's spells spends: nothing, `cost` of the item's charges, or one of
 * the `count` casts a rest returns that `key` counts, shared by every spell of its group.
 */
export type ItemCastSpend =
  | { kind: "free" }
  | { kind: "charges"; cost: number }
  | { kind: "uses"; key: string; count: number; reset: "short" | "long" };

/** A spell an item casts, as `attachedSpellsSchema` names it, with the level the item casts it at where it states one. */
export type ItemSpellCast = {
  name: string;
  source?: string;
  level?: number;
  spend: ItemCastSpend;
};

/** The casts per rest an `attachedSpells` key counts: `1` is shared by the group, `1e` is for each spell. */
const USES_KEY = /^(\d+)(e?)$/;

/**
 * Every spell an item casts and what each cast spends, `[]` for one that names none. A bare
 * list is cast freely, as is `will`, `ritual`, `limited` and `other`, which print no count
 * the sheet tracks; `charges` spends the key's count of the item's charges, and `daily` and
 * `rest` spend one of that many casts, returned on a long or a short rest. A name reads as
 * `attachedSpellsSchema` reads it, `name#level` casting at that level.
 */
export function attachedSpellCasts(row: Record<string, unknown>): ItemSpellCast[] {
  const attached = z
    .union([spellNameListSchema, z.record(z.string(), z.unknown())])
    .safeParse(row.attachedSpells).data;
  if (!attached) return [];
  const cast = (written: string, spend: ItemCastSpend): ItemSpellCast[] => {
    const [ref] = spellRefs([written]) ?? [];
    const level = /#(\d+)$/.exec(written.split("|").at(-1) ?? "")?.[1];
    return ref ? [{ ...ref, ...(level && { level: Number(level) }), spend }] : [];
  };
  if (Array.isArray(attached)) return attached.flatMap((name) => cast(name, { kind: "free" }));
  const itemName = typeof row.name === "string" ? row.name : "";
  return Object.entries(attached).flatMap(([group, value]) => {
    if (group === "ability") return [];
    if (Array.isArray(value)) return value.flatMap((name) => cast(String(name), { kind: "free" }));
    return Object.entries((value ?? {}) as Record<string, unknown>).flatMap(([key, names]) => {
      const written = namesIn(names);
      if (group === "charges") {
        return written.flatMap((name) => cast(name, { kind: "charges", cost: Number(key) }));
      }
      const counted = USES_KEY.exec(key);
      if (!counted || (group !== "daily" && group !== "rest")) {
        return written.flatMap((name) => cast(name, { kind: "free" }));
      }
      const count = Number(counted[1]);
      const reset = group === "rest" ? "short" : "long";
      return written.flatMap((name) => {
        const shared = counted[2] === "" ? `${group}|${key}` : `${group}|${key}|${name}`;
        return cast(name, { kind: "uses", key: `${itemName}|${shared}`, count, reset });
      });
    });
  });
}

const UPCAST_BY_CHARGE =
  /\bincrease the (?:spell(?: slot)?(?:'s)? )?level by (?:one|1) for each additional charge/i;
const CHARGE_CAP = /\bexpend no more than (\d+) charges?\b/i;

/**
 * Where an item raises the level of its spell by one for each charge past the first, the most
 * charges one cast may take (null where the item prints no cap); undefined for an item that
 * prints no such rule.
 */
export function itemUpcastCharges(row: { entries?: unknown }): { cap: number | null } | undefined {
  const text = JSON.stringify(row.entries ?? []);
  if (!UPCAST_BY_CHARGE.test(text)) return undefined;
  const cap = CHARGE_CAP.exec(text)?.[1];
  return { cap: cap ? Number(cap) : null };
}

/**
 * The save DC an item prints for its spells, such as `{@dc 15}`, or undefined where it prints
 * none or several: the sheet cannot tell which spell each belongs to, so it names none.
 */
export function itemSpellDc(row: { entries?: unknown }): number | undefined {
  const dcs = new Set(
    [...JSON.stringify(row.entries ?? []).matchAll(/\{@dc (\d+)\}/g)].map((found) =>
      Number(found[1]),
    ),
  );
  return dcs.size === 1 ? [...dcs][0] : undefined;
}

/**
 * The spells an item adds for a character whose deity holds a given alignment, keyed by
 * that alignment's code (`LG`, `N`) however the entry writes it — `LG`, `Lawful Good`.
 * Names read as `attachedSpells` does; a key naming no alignment is dropped.
 */
export const attachedSpellsByDeityAlignmentSchema = z
  .looseObject({
    attachedSpellsByDeityAlignment: z
      .record(z.string(), spellNameListSchema)
      .optional()
      .catch(undefined),
  })
  .transform(({ attachedSpellsByDeityAlignment }) => {
    const byCode: Record<string, { name: string; source?: string }[]> = {};
    for (const [alignment, names] of Object.entries(attachedSpellsByDeityAlignment ?? {})) {
      const code = alignmentCode(alignment);
      const spells = spellRefs(names);
      if (code && spells) byCode[code] = [...(byCode[code] ?? []), ...spells];
    }
    return Object.keys(byCode).length > 0 ? byCode : undefined;
  });

/** Upstream's one-letter `dmgType` codes, spelled out. */
export const DAMAGE_TYPES: Readonly<Record<string, string>> = {
  A: "acid",
  B: "bludgeoning",
  C: "cold",
  F: "fire",
  I: "poison",
  L: "lightning",
  N: "necrotic",
  O: "force",
  P: "piercing",
  R: "radiant",
  S: "slashing",
  T: "thunder",
  Y: "psychic",
};

/** `+1`, as upstream writes a magic weapon's bonus. Anything else adds nothing rather than refusing the row. */
const signedBonus = z
  .string()
  .regex(/^[+-]\d+$/)
  .transform(Number)
  .optional()
  .catch(undefined);

/** An abbreviation, or `{uid, note}` as `Lance` (XPHB) writes one. */
const weaponPropertySchema = z.union([
  z.string().min(1),
  z.looseObject({ uid: z.string().min(1), note: z.string().optional() }),
]);

function rangedTraits({
  range,
  ammoType,
  reload,
}: {
  range?: string | undefined;
  ammoType?: string | undefined;
  reload?: number | undefined;
}) {
  const [normal = 0, long = 0] = range?.split("/").map(Number) ?? [];
  return {
    ...(range && { range: { normal, long } }),
    ...(ammoType && { ammoType: ammoType.toLowerCase() }),
    ...(reload && { reload }),
  };
}

/**
 * A weapon's category, printed damage and what an attack with it reads, `undefined` for an
 * item that states neither a category nor a die. `dice` is `dmg1` as printed: a magic
 * weapon's `bonusWeapon` is an attack-time bonus, not part of the die, and lands in
 * `bonus` beside `bonusWeaponAttack` and `bonusWeaponDamage`. A code outside
 * `DAMAGE_TYPES` passes through as written.
 *
 * `baseName` is the weapon a named magic item is built on, `dagger` for `Dagger of Venom`
 * (DMG), so a proficiency in the one weapon covers it. A staff states `staff: true` and no
 * `baseItem` — `Staff of Power` (DMG), and the `Staff` (PHB) focus — and is a quarterstaff.
 *
 * `mastery` is the row's own `{@itemMastery}` references, such as `Topple|XPHB`; a named
 * magic item that states none takes its base item's, which the caller looks up from `baseName`.
 *
 * `range` is the normal and long range in feet, `80/320` as upstream writes it. `ammoType` is
 * the ammunition's uid, lowercase and sourceless where upstream names no source: `arrow|phb`,
 * `energy cell`. `reload` is the shots a firearm holds.
 *
 * `kind` is ranged for a type code of `R` and melee otherwise, since a staff (`SCF`) and a
 * claw (`OTH`) that state a die are swung. A malformed property list or bonus degrades to
 * none rather than dropping the weapon.
 */
export const weaponTraitSchema = z
  .looseObject({
    type: z.string().optional().catch(undefined),
    baseItem: z.string().min(1).optional().catch(undefined),
    staff: z.boolean().optional().catch(undefined),
    weaponCategory: z.enum(["simple", "martial"]).optional(),
    dmg1: z.string().min(1).optional(),
    dmg2: z.string().min(1).optional().catch(undefined),
    dmgType: z.string().min(1).optional(),
    property: z.array(weaponPropertySchema).optional().catch(undefined),
    mastery: z.array(z.string().min(1)).optional().catch(undefined),
    range: z
      .string()
      .regex(/^\d+\/\d+$/)
      .optional()
      .catch(undefined),
    ammoType: z.string().min(1).optional().catch(undefined),
    reload: z.int().min(1).optional().catch(undefined),
    bonusWeapon: signedBonus,
    bonusWeaponAttack: signedBonus,
    bonusWeaponDamage: signedBonus,
  })
  .transform((item) => {
    const { weaponCategory, dmg1, dmg2, dmgType } = item;
    if (weaponCategory === undefined && dmg1 === undefined) return undefined;
    const type = dmgType === undefined ? null : (DAMAGE_TYPES[dmgType] ?? dmgType);
    const both = item.bonusWeapon ?? 0;
    return {
      category: weaponCategory ?? null,
      damage: dmg1 === undefined ? null : { dice: dmg1, type },
      kind: item.type?.split("|")[0] === "R" ? ("ranged" as const) : ("melee" as const),
      ...(item.baseItem && { baseName: item.baseItem.split("|")[0] }),
      ...(!item.baseItem && item.staff && { baseName: "quarterstaff" }),
      ...(item.property && { properties: item.property }),
      ...(item.mastery?.length && { mastery: item.mastery }),
      ...rangedTraits(item),
      ...(dmg2 && { versatileDamage: dmg2 }),
      bonus: {
        attack: both + (item.bonusWeaponAttack ?? 0),
        damage: both + (item.bonusWeaponDamage ?? 0),
      },
    };
  });

/**
 * An item row from `content.db`'s `items` table, addressed by `(name, source)`. `json`
 * carries the same entry shape a homebrew item does — see the module docs above — so
 * `homebrewItemSchema` validates either.
 */
export const itemRecordSchema = z.strictObject({
  name: z.string().min(1),
  source: z.string().min(1),
  edition: z.enum(EDITIONS),
  kind: z.enum(["item", "itemGroup", "baseitem", "magicvariant"]),
  type: z.string().nullable(),
  rarity: z.string().nullable(),
  requiresAttunement: z.boolean(),
  json: homebrewItemSchema,
});

export type ItemRecord = z.infer<typeof itemRecordSchema>;
