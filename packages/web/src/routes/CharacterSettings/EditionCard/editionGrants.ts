import { type CharacterDefinition, type ContentRef, refKey } from "@dnd/character";
import type { OfferedFeat } from "../../../lib/improvementFeats.ts";
import {
  type FeatOffers,
  type Origin,
  type OriginGrantor,
  withFeatBlock,
  withOriginFeat,
  withOriginPick,
} from "../../../lib/originFeats.ts";
import { type Granted, swapGrants } from "../../../lib/proficiencyGrants.ts";
import { searchHitKey } from "../../../lib/searchHitKey.ts";

type Increase = CharacterDefinition["abilityIncreases"][number];

/**
 * The feat an origin's new row grants: the row as a feat's `grantedBy` names it, absent where
 * the character holds none; what it offers, `undefined` where its feats stay as they are, as a
 * homebrew background's do; and the feat the player took where it offers a choice.
 */
type OriginFeatGrant = {
  grantor: OriginGrantor | undefined;
  offers: FeatOffers | undefined;
  chosen?: OfferedFeat | undefined;
};

/** What the rows grant before and after an edition change, the old rows' grants resolved in the new edition. */
export type EditionGrants = {
  before: Granted;
  after: Granted;
  /** The race's and background's increases under the new rows. */
  increases: Increase[];
  /** The spells the new rows give outright. */
  spells: ContentRef[];
  feats: Record<Origin, OriginFeatGrant>;
};

const fromOrigin = (increase: Increase) =>
  increase.grantedBy === "race" || increase.grantedBy === "background";

/** `feats` with `origin`'s feat in step with its new row: the fixed one, or the one the player took. */
function withOrigin(
  feats: CharacterDefinition["feats"],
  origin: Origin,
  { grantor, offers, chosen }: OriginFeatGrant,
) {
  if (!offers) return feats;
  const kept = withOriginFeat(feats, origin, grantor, offers);
  return chosen && grantor ? withOriginPick(kept, grantor, chosen) : kept;
}

/**
 * `blocks` with the spell list an origin's row names for the feat it lands, as `magic
 * initiate; wizard` does: the fixed feat, or the one the player took.
 */
function landedBlock(
  blocks: CharacterDefinition["spellBlocks"],
  { offers, chosen }: OriginFeatGrant,
): CharacterDefinition["spellBlocks"] {
  const landed = chosen ?? (offers?.fixed ? offers.options[0] : undefined);
  const offer =
    landed && offers?.options.find((each) => searchHitKey(each) === searchHitKey(landed));
  return offer && "source" in offer && offer.block !== undefined
    ? withFeatBlock(blocks, offer, offer.block)
    : blocks;
}

/**
 * `definition`, already moved to its new edition, with what its old rows granted taken out and
 * what its new rows grant landed. A proficiency both grant keeps its level, so expertise in it
 * survives. A spell the new rows give replaces a pick of it. A feat the old background, race
 * or subrace granted stays only where the new row offers it, and the new row's fixed feat, or
 * the one the player took, lands.
 */
export function withEditionGrants(
  definition: CharacterDefinition,
  { before, after, increases, spells, feats }: EditionGrants,
): CharacterDefinition {
  const given = new Set(spells.map(refKey));
  const origins = Object.entries(feats) as [Origin, OriginFeatGrant][];
  return {
    ...definition,
    feats: origins.reduce(
      (held, [origin, grant]) => withOrigin(held, origin, grant),
      definition.feats,
    ),
    spellBlocks: origins.reduce(
      (blocks, [, grant]) => landedBlock(blocks, grant),
      definition.spellBlocks,
    ),
    proficiencies: swapGrants(definition.proficiencies, before, after),
    abilityIncreases: [
      ...definition.abilityIncreases.filter((increase) => !fromOrigin(increase)),
      ...increases,
    ],
    spells: [
      ...definition.spells.filter(
        (spell) => !("name" in spell.ref && given.has(refKey(spell.ref))),
      ),
      ...spells.map((ref) => ({ ref, prepared: true, granted: true as const })),
    ],
  };
}
