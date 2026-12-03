import type { CharacterRecord } from "@dnd/character";
import { useState } from "react";
import { Card } from "../../../components/Card.tsx";
import { useReturnFocus } from "../../../hooks/useReturnFocus.ts";
import { EDITION_LABELS } from "../../../lib/editionLabels.ts";
import { EditionChangeDialog } from "./EditionChangeDialog.tsx";
import { otherEdition } from "./useEditionChange.ts";

/** The rules the character is built under, and the way to move it to the other edition's. */
export function EditionCard({
  character,
  buttonClass,
}: {
  character: CharacterRecord;
  buttonClass: string;
}) {
  const [changing, setChanging] = useState(false);
  const button = useReturnFocus<HTMLButtonElement>(changing);
  const { edition } = character.definition;
  return (
    <Card title="Edition">
      <p className="mb-2 text-row">Built under the {EDITION_LABELS[edition]} rules.</p>
      <button
        ref={button}
        type="button"
        aria-haspopup="dialog"
        onClick={() => setChanging(true)}
        className={`${buttonClass} text-ink`}
      >
        Change to the {EDITION_LABELS[otherEdition(edition)]} rules
      </button>
      {changing && <EditionChangeDialog character={character} onClose={() => setChanging(false)} />}
    </Card>
  );
}
