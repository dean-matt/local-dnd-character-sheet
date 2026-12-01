import type { BeastShape } from "@dnd/catalog";
import type { CharacterDerived, CharacterRecord } from "@dnd/character";
import { useRef, useState } from "react";
import { useAnnouncedStateWrite } from "../../../../hooks/useAnnouncedStateWrite.ts";
import { useCharacterState } from "../../../../hooks/useCharacterState.ts";
import { Announcer } from "../../../Announcer.tsx";
import { WildShapeDialog } from "./WildShapeDialog.tsx";

const BUTTON =
  "h-6 rounded-control border border-border bg-surface px-2 font-semibold text-label hover:bg-subtle aria-disabled:cursor-not-allowed aria-disabled:opacity-50";

/**
 * A 2014 Wild Shape's Use, which opens the beasts its limits allow; `onChoose` spends the use
 * with the pick and resolves whether it landed, which closes the dialog. The beast the
 * character is, where they are one, shows beside it with Revert, which clears it in one state
 * write.
 */
export function WildShapeUse({
  character,
  limits,
  blocked,
  busy,
  error,
  onChoose,
}: {
  character: CharacterRecord;
  limits: NonNullable<CharacterDerived["wildShape"]>;
  blocked: string | null;
  busy: boolean;
  error: string | undefined;
  onChoose: (beast: BeastShape) => Promise<boolean>;
}) {
  const play = useCharacterState(character.id);
  const reverting = useAnnouncedStateWrite(character.id);
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const form = play.data?.state.wildShape;
  const disabled = busy || blocked !== null;

  function close() {
    setOpen(false);
    opener.current?.focus();
  }

  async function choose(beast: BeastShape) {
    if (await onChoose(beast)) close();
  }

  async function revert() {
    if (reverting.writing || !play.data || !form) return;
    await reverting.write({ ...play.data.state, wildShape: null }, `Reverted from ${form.name}.`);
  }

  return (
    <>
      <button
        ref={opener}
        type="button"
        aria-label="Use Wild Shape"
        title={blocked ?? "Use"}
        aria-disabled={disabled}
        onClick={() => !disabled && setOpen(true)}
        className={BUTTON}
      >
        Use
      </button>
      {form && (
        <>
          <span className="text-row">As {form.name}</span>
          <button
            type="button"
            aria-label={`Revert from ${form.name}`}
            title="Revert"
            aria-disabled={reverting.writing}
            onClick={revert}
            className={BUTTON}
          >
            Revert
          </button>
        </>
      )}
      {open && (
        <WildShapeDialog
          edition={character.definition.edition}
          limits={limits}
          busy={busy}
          error={error}
          onChoose={choose}
          onClose={close}
        />
      )}
      {reverting.error && (
        <span role="alert" className="text-error text-row">
          Wild Shape was not reverted: {reverting.error.message}
        </span>
      )}
      <Announcer announced={reverting.announced} />
    </>
  );
}
