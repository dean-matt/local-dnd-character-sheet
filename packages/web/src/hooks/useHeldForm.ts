import { monsterStatistics, monsterTraits } from "@dnd/catalog";
import { useCharacterState } from "./useCharacterState.ts";
import { useMonsterRow } from "./useMonsterRow.ts";

/**
 * The form whose numbers stand in for the character's: a Polymorph, or else a Wild Shape, with
 * its stat block's statistics and traits beside the play state they were read with. Null in the
 * character's own form, until the monster row loads, and where the row prints a score, armor
 * class, challenge rating, initiative or speed that is not plain.
 */
export function useHeldForm(characterId: string) {
  const state = useCharacterState(characterId).data?.state;
  const held = state?.polymorph
    ? { kind: "polymorph" as const, ref: state.polymorph }
    : state?.wildShape
      ? { kind: "wildShape" as const, ref: state.wildShape }
      : null;
  const monster = useMonsterRow(held?.ref ?? null);
  const json = monster.data?.json;
  const statistics = json ? monsterStatistics(json) : null;
  if (!state || !held || !json || !statistics) return null;
  return {
    kind: held.kind,
    form: { name: held.ref.name, ...statistics },
    traits: monsterTraits(json),
    state,
  };
}
