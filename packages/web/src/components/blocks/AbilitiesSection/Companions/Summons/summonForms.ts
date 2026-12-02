/**
 * What a spell lets the player summon: the creatures its text tags, such as Find Familiar's
 * listed forms, and where Find Familiar is cast by a warlock with Pact of the Chain, the special
 * forms that pact tags too.
 */
import type { CharacterFeatures, RefQuery, SheetSpell } from "@dnd/catalog";
import type { ContentRef } from "@dnd/character";
import { refsIn } from "../../../../../lib/rulesRefs.ts";

const FIND_FAMILIAR = "Find Familiar";
const PACT_OF_THE_CHAIN = "Pact of the Chain";

/** What tells two catalog spells or creatures apart in a pick. */
export const formKey = (ref: ContentRef) => `${ref.name}|${ref.source}`;

/** A catalog spell the character casts, by name and source, at its own level. */
export type SummonSpell = { name: string; source: string; level: number; origin?: string };

const creatureRefs = (entries: unknown) =>
  [...refsIn(entries).values()].filter((ref) => ref.tag === "creature");

/** The character's catalog spells whose text tags a creature, as every summoning spell's does. */
export function summonSpells(spells: SheetSpell[]): SummonSpell[] {
  return spells.flatMap((spell) =>
    spell.resolved && spell.source && creatureRefs(spell.entries).length > 0
      ? [
          {
            name: spell.name,
            source: spell.source,
            level: spell.level,
            ...(spell.origin && { origin: spell.origin.name }),
          },
        ]
      : [],
  );
}

/** The creatures `spell`'s text tags, with Pact of the Chain's where it is Find Familiar and the character holds the pact. */
export function taggedForms(
  spell: SheetSpell | undefined,
  features: CharacterFeatures | undefined,
): RefQuery[] {
  if (!spell?.resolved) return [];
  const pact =
    spell.name === FIND_FAMILIAR
      ? features?.groups
          .filter((group) => group.origin === "optionalFeature")
          .flatMap((group) => group.features)
          .find((feature) => feature.resolved && feature.name === PACT_OF_THE_CHAIN)
      : undefined;
  return [...creatureRefs(spell.entries), ...(pact?.resolved ? creatureRefs(pact.entries) : [])];
}
