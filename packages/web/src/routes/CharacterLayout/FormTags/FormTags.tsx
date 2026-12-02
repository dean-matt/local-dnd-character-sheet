import { useCharacterState } from "../../../hooks/useCharacterState.ts";
import { FormTag } from "./FormTag.tsx";
import { heldForms } from "./heldForms.ts";

/**
 * A header tag per form the character holds, naming it on every page. It opens the form's stat
 * block, a Wild Shape's with the druid's own mental scores, and an End control that ends the
 * form in one announced state write.
 */
export function FormTags({ characterId }: { characterId: string }) {
  const state = useCharacterState(characterId).data?.state;
  if (!state) return null;
  return heldForms(state).map((held) => (
    <FormTag key={held.title} characterId={characterId} held={held} />
  ));
}
