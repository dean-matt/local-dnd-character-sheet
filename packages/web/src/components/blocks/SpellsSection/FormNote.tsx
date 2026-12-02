import type { CharacterDerived } from "@dnd/character";
import { useCharacterState } from "../../../hooks/useCharacterState.ts";
import { useConcentrationName } from "../../../hooks/useConcentrationName.ts";
import { formCastNote } from "../../../lib/formLimits.ts";

/**
 * Says whether a character in a form can cast spells, as its `beastSpells` decides, and that its
 * concentration continues, naming the spell where it holds one; nothing in its own form.
 */
export function FormNote({
  id,
  beastSpells,
}: {
  id: string;
  beastSpells: CharacterDerived["beastSpells"];
}) {
  const stored = useCharacterState(id).data?.state;
  const concentrating = useConcentrationName(stored?.concentration ?? null);
  const text = stored && formCastNote(stored, beastSpells);
  if (!text) return null;
  return (
    <p className="text-accent-text text-label">
      {text} Concentration{concentrating ? ` on ${concentrating}` : ""} continues.
    </p>
  );
}
