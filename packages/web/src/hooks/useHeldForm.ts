import { monsterStatistics } from "@dnd/catalog";
import type { CharacterDefinition } from "@dnd/character";
import { useCharacterState } from "./useCharacterState.ts";
import { useMonsterRow } from "./useMonsterRow.ts";

/**
 * The form whose numbers stand in for the character's: a Polymorph, or else a 2014 Wild Shape,
 * with its stat block's statistics beside the play state they were read with. Null in the
 * character's own form, under a 2024 Wild Shape, until the monster row loads, and where the row
 * prints a score, armor class, challenge rating, initiative or speed that is not plain.
 */
export function useHeldForm(
  characterId: string,
  definition: Pick<CharacterDefinition, "edition"> | undefined,
) {
  const state = useCharacterState(characterId).data?.state;
  const held = state?.polymorph
    ? { kind: "polymorph" as const, ref: state.polymorph }
    : state?.wildShape && definition?.edition === "classic"
      ? { kind: "wildShape" as const, ref: state.wildShape }
      : null;
  const monster = useMonsterRow(held?.ref ?? null);
  const statistics = monster.data ? monsterStatistics(monster.data.json) : null;
  if (!state || !held || !statistics) return null;
  return { kind: held.kind, form: { name: held.ref.name, ...statistics }, state };
}
