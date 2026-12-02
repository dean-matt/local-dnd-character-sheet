import { useCharacterState } from "../../../hooks/useCharacterState.ts";
import { useConcentrationName } from "../../../hooks/useConcentrationName.ts";
import { formCastNote } from "../../../lib/formLimits.ts";

/**
 * Says a character in a form can't cast spells, and that its concentration continues, naming the
 * spell where it holds one; nothing in its own form.
 */
export function FormNote({ id }: { id: string }) {
  const stored = useCharacterState(id).data?.state;
  const concentrating = useConcentrationName(stored?.concentration ?? null);
  const text = stored && formCastNote(stored);
  if (!text) return null;
  return (
    <p className="text-accent-text text-label">
      {text} Concentration{concentrating ? ` on ${concentrating}` : ""} continues.
    </p>
  );
}
