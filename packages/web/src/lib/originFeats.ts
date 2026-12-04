import type { FeatRecord } from "@dnd/catalog";
import { type CharacterDefinition, catalogRef, type EntryRef, entryKey } from "@dnd/character";
import { z } from "zod";
import type { OfferedFeat } from "./improvementFeats.ts";
import { searchHitKey, searchHitRef } from "./searchHitKey.ts";
import { withSpellBlock } from "./spellGrantors.ts";

type Feats = CharacterDefinition["feats"];
type Blocks = CharacterDefinition["spellBlocks"];

/**
 * A feat a background, race or subrace offers, catalog or homebrew. Where the row names a variant of
 * a feat the catalog holds once, such as `magic initiate; cleric`, `block` is the position
 * of the spell list in the feat's `additionalSpells` and `list` that list's name.
 */
type OriginFeat = OfferedFeat & { block?: number; list?: string };

/** The feats a background, race or subrace grants, and whether the character has no say in which. */
export interface FeatOffers {
  options: OriginFeat[];
  fixed: boolean;
}

const alternativeSchema = z.record(z.string(), z.unknown());
const categorySchema = z.object({ anyFromCategory: z.object({ category: z.array(z.string()) }) });
const anySchema = z.object({ any: z.int() });

const spellListsSchema = z.array(z.object({ name: z.string().optional() }));

const lowerKey = (name: string, source: string) => `${name}|${source}`.toLowerCase();

/** The feats a `name|source` key names; a `base; variant` name with no row of its own names the base's row and the variant's spell list. */
function featsNamedBy(key: string, catalog: readonly FeatRecord[]): OriginFeat[] {
  const lower = key.toLowerCase();
  const exact = catalog.filter(({ name, source }) => lowerKey(name, source) === lower);
  if (exact.length > 0) return exact;
  const [named = "", source = ""] = lower.split("|");
  const [base = "", variant] = named.split(";").map((part) => part.trim());
  if (!variant) return [];
  return catalog
    .filter(({ name, source: from }) => lowerKey(name, from) === `${base}|${source}`)
    .map((row) => {
      const lists = spellListsSchema.safeParse(row.json.additionalSpells).data ?? [];
      const block = lists.findIndex((list) => list.name?.toLowerCase().startsWith(variant));
      return block < 0 ? row : { ...row, block, list: lists[block]?.name };
    });
}

/**
 * The feats a background, race or subrace row's `feats` offers from `feats`, catalog and
 * homebrew. Each entry of the list is an alternative; a `name|source` key names one catalog
 * feat, `anyFromCategory` every feat of those categories, homebrew among them, and `any` every
 * feat. Upstream writes no entry with two feats at the pinned tag, so each key is its own
 * alternative. A name no catalog feat answers offers nothing.
 */
export function featOffers(
  json: Record<string, unknown>,
  feats: readonly OfferedFeat[],
): FeatOffers {
  const alternatives = z.array(alternativeSchema).safeParse(json.feats).data ?? [];
  const catalog = feats.filter((row): row is FeatRecord => "source" in row);
  const open = (alternative: Record<string, unknown>) =>
    categorySchema.safeParse(alternative).success || anySchema.safeParse(alternative).success;
  const options = alternatives.flatMap((alternative): OriginFeat[] => {
    if (anySchema.safeParse(alternative).success) return [...feats];
    const category = categorySchema.safeParse(alternative).data?.anyFromCategory.category;
    if (category) return feats.filter(({ json: feat }) => category.includes(String(feat.category)));
    return Object.keys(alternative).flatMap((key) => featsNamedBy(key, catalog));
  });
  const unique = options.filter(
    (row, i) => options.findIndex((each) => searchHitKey(each) === searchHitKey(row)) === i,
  );
  const [only] = alternatives;
  return {
    options: unique,
    fixed: alternatives.length === 1 && unique.length === 1 && only !== undefined && !open(only),
  };
}

/** What grants a feat at character creation: the background, or the race or its subrace. */
export type Origin = "background" | "race";

type Grantor = NonNullable<Feats[number]["grantedBy"]>;

/** The row granting an origin's feat, as a feat's `grantedBy` names it. */
export type OriginGrantor = Extract<Grantor, { kind: "background" | "race" | "subrace" }>;

const KINDS: Record<Origin, readonly Grantor["kind"][]> = {
  background: ["background"],
  race: ["race", "subrace"],
};

const grantorKey = (by: Grantor) =>
  [by.kind, entryKey(by.ref), "race" in by ? entryKey(by.race) : ""].join("|");

/** The feats `origin` granted. */
export const heldFrom = (feats: Feats, origin: Origin) =>
  feats.filter((entry) => entry.grantedBy && KINDS[origin].includes(entry.grantedBy.kind));

export const heldFromBackground = (feats: Feats) => heldFrom(feats, "background");

/**
 * `feats` with `origin`'s feat in step with what `grantor` offers: a feat another row of the
 * origin granted, or one `grantor` does not offer, goes; a fixed feat is added; a chosen one
 * stays. `grantor` is absent where the character holds no such row. Returns `feats` itself
 * where nothing changes.
 */
export function withOriginFeat(
  feats: Feats,
  origin: Origin,
  grantor: OriginGrantor | undefined,
  offers: FeatOffers,
): Feats {
  const offered = new Set(offers.options.map(searchHitKey));
  const owned = new Set(heldFrom(feats, origin));
  const keep = (entry: Feats[number]) =>
    !owned.has(entry) ||
    (grantor !== undefined &&
      entry.grantedBy !== undefined &&
      grantorKey(entry.grantedBy) === grantorKey(grantor) &&
      offered.has(entryKey(entry.ref)));
  const kept = feats.filter(keep);
  const [fixed] = offers.options;
  const next =
    grantor &&
    offers.fixed &&
    fixed &&
    !heldFrom(kept, origin).length &&
    !kept.some((entry) => entryKey(entry.ref) === searchHitKey(fixed))
      ? [...kept, { ref: searchHitRef(fixed), grantedBy: grantor }]
      : kept;
  return next.length === feats.length && next.every((entry, i) => entry === feats[i])
    ? feats
    : next;
}

/** The row granting a race's feat: a catalog subrace where the character holds one, else the race. */
export function raceGrantor(
  race: CharacterDefinition["race"] | undefined,
  subrace: CharacterDefinition["subrace"],
): OriginGrantor | undefined {
  const parent = catalogRef(race);
  const own = catalogRef(subrace);
  if (own && parent) return { kind: "subrace", ref: own, race: parent };
  return race && { kind: "race", ref: race };
}

/** `feats` without the feat `origin` granted. */
export const withoutOriginFeat = (feats: Feats, origin: Origin): Feats => {
  const owned = new Set(heldFrom(feats, origin));
  return feats.filter((entry) => !owned.has(entry));
};

/** `withOriginFeat` for the background `background`. */
export const withBackgroundFeat = (
  feats: Feats,
  background: EntryRef | undefined,
  offers: FeatOffers,
): Feats =>
  withOriginFeat(
    feats,
    "background",
    background && { kind: "background", ref: background },
    offers,
  );

/** `feats` with `pick` as the feat `grantor` grants in place of the one its origin granted. */
export function withOriginPick(feats: Feats, grantor: OriginGrantor, pick: OfferedFeat): Feats {
  const origin: Origin = grantor.kind === "background" ? "background" : "race";
  return [...withoutOriginFeat(feats, origin), { ref: searchHitRef(pick), grantedBy: grantor }];
}

/** `feats` with `pick` as the background's feat in place of the one held. */
export const withBackgroundPick = (feats: Feats, background: EntryRef, pick: OfferedFeat): Feats =>
  withOriginPick(feats, { kind: "background", ref: background }, pick);

/**
 * `blocks` with the spell list `block` chosen for `feat`, or `blocks` itself where it
 * already is.
 */
export const withFeatBlock = (
  blocks: Blocks,
  feat: Pick<FeatRecord, "name" | "source">,
  block: number,
): Blocks =>
  withSpellBlock(blocks, { kind: "feat", ref: { name: feat.name, source: feat.source } }, block);
