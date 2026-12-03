import { type CharacterDefinition, type ContentRef, refKey } from "@dnd/character";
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
};

const fromOrigin = (increase: Increase) =>
  increase.grantedBy === "race" || increase.grantedBy === "background";

/**
 * `definition`, already moved to its new edition, with what its old rows granted taken out and
 * what its new rows grant landed. A proficiency both grant keeps its level, so expertise in it
 * survives. A spell the new rows give replaces a pick of it.
 */
export function withEditionGrants(
  definition: CharacterDefinition,
  { before, after, increases, spells }: EditionGrants,
): CharacterDefinition {
  const given = new Set(spells.map(refKey));
  return {
    ...definition,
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
