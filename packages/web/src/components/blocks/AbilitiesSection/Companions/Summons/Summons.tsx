import {
  type CharacterDerived,
  type CharacterRecord,
  type Summon,
  summonName,
  withoutSummon,
  withSummon,
} from "@dnd/character";
import { useRef, useState } from "react";
import { useAnnouncedStateWrite } from "../../../../../hooks/useAnnouncedStateWrite.ts";
import { useCharacterState } from "../../../../../hooks/useCharacterState.ts";
import { Announcer } from "../../../../Announcer.tsx";
import { Card } from "../../../../Card.tsx";
import { SummonCard } from "./SummonCard.tsx";
import { SummonDialog } from "./SummonDialog.tsx";

const ACTION =
  "font-semibold text-label hover:underline aria-disabled:cursor-not-allowed aria-disabled:opacity-50";

/**
 * The creatures the character has summoned, such as a familiar or a spirit Summon Beast calls,
 * each until the player dismisses it, and Add, which opens the dialog that summons one. Adding
 * and dismissing are each one state write and one undo entry. Nothing shows until state loads.
 */
export function Summons({
  character,
  derived,
}: {
  character: CharacterRecord;
  derived: CharacterDerived;
}) {
  const state = useCharacterState(character.id);
  const replace = useAnnouncedStateWrite(character.id);
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  if (!state.isSuccess) return null;
  const { summons } = state.data.state;

  function close() {
    replace.reset();
    setOpen(false);
    opener.current?.focus();
  }

  async function add(summon: Summon) {
    if (
      await replace.write((latest) => withSummon(latest, summon), `${summonName(summon)} summoned.`)
    )
      close();
  }

  async function dismiss(summon: Summon) {
    if (
      await replace.write(
        (latest) => withoutSummon(latest, summon.id),
        `${summonName(summon)} dismissed.`,
      )
    )
      opener.current?.focus();
  }

  return (
    <>
      <Card
        title="Summoned Creatures"
        action={
          <button
            ref={opener}
            type="button"
            aria-label="Add a summoned creature"
            onClick={() => setOpen(true)}
            className={ACTION}
          >
            Add
          </button>
        }
      >
        {summons.length === 0 && <p className="text-muted">None summoned.</p>}
        {!open && replace.error && (
          <p role="alert" className="text-error text-row">
            The creature was not dismissed: {replace.error.message}
          </p>
        )}
        <Announcer announced={replace.announced} />
      </Card>
      {summons.map((summon) => (
        <SummonCard
          key={summon.id}
          character={character}
          derived={derived}
          summon={summon}
          busy={replace.writing}
          onDismiss={() => dismiss(summon)}
        />
      ))}
      {open && (
        <SummonDialog
          character={character}
          busy={replace.writing}
          error={replace.error ? `The creature was not added: ${replace.error.message}` : undefined}
          onAdd={add}
          onClose={close}
        />
      )}
    </>
  );
}
