import type { CharacterState } from "@dnd/character";
import { useCharacterState } from "../../../hooks/useCharacterState.ts";
import { useConcentrationName } from "../../../hooks/useConcentrationName.ts";

/** What the form `state` holds rules out, naming it; null in the character's own form. */
function ruledOut({ polymorph, wildShape }: CharacterState) {
  if (polymorph) return `Can't cast spells or speak while polymorphed into ${polymorph.name}.`;
  if (wildShape) return `Can't cast spells as ${wildShape.name}.`;
  return null;
}

/**
 * Says a character in a form can't cast spells, and that its concentration continues, naming the
 * spell where it holds one; nothing in its own form.
 */
export function FormNote({ id }: { id: string }) {
  const stored = useCharacterState(id).data?.state;
  const concentrating = useConcentrationName(stored?.concentration ?? null);
  const text = stored && ruledOut(stored);
  if (!text) return null;
  return (
    <p className="text-accent-text text-label">
      {text} Concentration{concentrating ? ` on ${concentrating}` : ""} continues.
    </p>
  );
}
