import { type CharacterDefinition, type ContentRef, refKey } from "@dnd/character";
import {
  type BackgroundFeatOffers,
  withBackgroundFeat,
  withBackgroundPick,
} from "../../../lib/backgroundFeats.ts";
import type { OfferedFeat } from "../../../lib/improvementFeats.ts";
import { type Granted, swapGrants } from "../../../lib/proficiencyGrants.ts";

type Increase = CharacterDefinition["abilityIncreases"][number];

/** What the rows grant before and after an edition change, the old rows' grants resolved in the new edition. */
export type EditionGrants = {
  before: Granted;
  after: Granted;
  /** The race's and background's increases under the new rows. */
  increases: Increase[];
  /** The spells the new rows give outright. */
  spells: ContentRef[];
  /** The feats the new background offers, `undefined` for a homebrew one, whose feat stays. */
  offers: BackgroundFeatOffers | undefined;
  /** The feat the player took where the new background offers a choice. */
  backgroundFeat?: OfferedFeat | undefined;
  /** Whether the new race or subrace grants a feat. */
  raceGrantsFeat: boolean;
};

const fromRace = (feat: CharacterDefinition["feats"][number]) =>
  feat.grantedBy?.kind === "race" || feat.grantedBy?.kind === "subrace";

const fromOrigin = (increase: Increase) =>
  increase.grantedBy === "race" || increase.grantedBy === "background";

/**
 * `definition`, already moved to its new edition, with what its old rows granted taken out and
 * what its new rows grant landed. A proficiency both grant keeps its level, so expertise in it
 * survives. A spell the new rows give replaces a pick of it. A feat the old background granted
 * stays only where the new one offers it, the new one's fixed feat lands, and a feat the old
 * race granted goes where the new race grants none.
 */
export function withEditionGrants(
  definition: CharacterDefinition,
  { before, after, increases, spells, offers, backgroundFeat, raceGrantsFeat }: EditionGrants,
): CharacterDefinition {
  const given = new Set(spells.map(refKey));
  const { background } = definition;
  const raced = raceGrantsFeat
    ? definition.feats
    : definition.feats.filter((feat) => !fromRace(feat));
  const offered = offers ? withBackgroundFeat(raced, background, offers) : raced;
  const feats = backgroundFeat ? withBackgroundPick(offered, background, backgroundFeat) : offered;
  return {
    ...definition,
    feats,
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
