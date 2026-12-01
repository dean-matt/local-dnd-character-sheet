import type { BeastShape } from "@dnd/catalog";
import type { CharacterDerived, CharacterRecord, CharacterState } from "@dnd/character";
import { useRef } from "react";
import { BeastDialog } from "../../../BeastDialog.tsx";

const BUTTON =
  "h-6 rounded-control border border-border bg-surface px-2 font-semibold text-label hover:bg-subtle aria-disabled:cursor-not-allowed aria-disabled:opacity-50";

/**
 * A 2014 Wild Shape's Use, which opens the beasts its limits allow; `onChoose` spends the use
 * with the pick and resolves whether it landed, which closes the dialog. The beast the
 * character is, where they are one, shows beside it with Revert, whose `onRevert` clears it.
 * The caller owns `open` so it can hide its own error while the dialog shows it.
 */
export function WildShapeUse({
  character,
  limits,
  form,
  blocked,
  busy,
  error,
  open,
  onOpenChange,
  onChoose,
  onRevert,
}: {
  character: CharacterRecord;
  limits: NonNullable<CharacterDerived["wildShape"]>;
  form: CharacterState["wildShape"];
  blocked: string | null;
  busy: boolean;
  error: string | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChoose: (beast: BeastShape) => Promise<boolean>;
  onRevert: () => void;
}) {
  const opener = useRef<HTMLButtonElement>(null);
  const disabled = busy || blocked !== null;

  function close() {
    onOpenChange(false);
    opener.current?.focus();
  }

  async function choose(beast: BeastShape) {
    if (await onChoose(beast)) close();
  }

  return (
    <>
      <button
        ref={opener}
        type="button"
        aria-label="Use Wild Shape"
        title={blocked ?? "Use"}
        aria-disabled={disabled}
        onClick={() => !disabled && onOpenChange(true)}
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
            aria-disabled={busy}
            onClick={onRevert}
            className={BUTTON}
          >
            Revert
          </button>
        </>
      )}
      {open && (
        <BeastDialog
          title="Wild Shape"
          confirm="Transform"
          edition={character.definition.edition}
          limits={limits}
          busy={busy}
          error={error && `Wild Shape was not used: ${error}`}
          onChoose={choose}
          onClose={close}
        />
      )}
    </>
  );
}
