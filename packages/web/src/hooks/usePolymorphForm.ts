import { monsterStatistics } from "@dnd/catalog";
import { useCharacterState } from "./useCharacterState.ts";
import { useMonsterRow } from "./useMonsterRow.ts";

/**
 * The form a spell such as Polymorph holds the character in, with its stat block's statistics,
 * beside the play state they were read with. Null in the character's own form, until the
 * monster row loads, and where the row prints a score, armor class, challenge rating,
 * initiative or speed that is not plain.
 */
export function usePolymorphForm(characterId: string) {
  const state = useCharacterState(characterId).data?.state;
  const polymorph = state?.polymorph ?? null;
  const monster = useMonsterRow(polymorph);
  const statistics = monster.data ? monsterStatistics(monster.data.json) : null;
  if (!state || !polymorph || !statistics) return null;
  return { form: { name: polymorph.name, ...statistics }, state };
}
