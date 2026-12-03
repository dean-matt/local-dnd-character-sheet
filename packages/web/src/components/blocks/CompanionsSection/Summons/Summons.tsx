import {
  type CharacterDerived,
  type CharacterRecord,
  type Summon,
  summonName,
  withoutSummon,
} from "@dnd/character";
import { useId, useRef, useState } from "react";
import { useAnnouncedStateWrite } from "../../../../hooks/useAnnouncedStateWrite.ts";
import { useCharacterState } from "../../../../hooks/useCharacterState.ts";
import { Announcer } from "../../../Announcer.tsx";
import { EmptyNote } from "../../../EmptyNote.tsx";
import { AddSummon } from "../../AddSummon/AddSummon.tsx";
import { GROUP_HEADING } from "../groupHeading.ts";
import { SummonCard } from "./SummonCard.tsx";

const ACTION =
  "font-semibold text-label hover:underline aria-disabled:cursor-not-allowed aria-disabled:opacity-50";

/**
 * The creatures the character has summoned, such as a familiar or a spirit Summon Beast calls,
 * each until the player dismisses it, and Add, which opens the dialog that summons one.
 * Dismissing is one state write and one undo entry. Nothing shows until state loads.
 */
export function Summons({
  character,
  derived,
}: {
  character: CharacterRecord;
  derived: CharacterDerived;
}) {
  const heading = useId();
  const state = useCharacterState(character.id);
  const replace = useAnnouncedStateWrite(character.id);
  const opener = useRef<HTMLButtonElement>(null);
  const [adding, setAdding] = useState(false);
  if (!state.isSuccess) return null;
  const { summons } = state.data.state;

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
    <section aria-labelledby={heading} className="flex flex-col gap-3">
      <div className="flex items-center gap-1.5">
        <h2 id={heading} className={GROUP_HEADING}>
          Summoned Creatures
        </h2>
        <span className="ml-auto flex items-center">
          <button
            ref={opener}
            type="button"
            aria-label="Add a summoned creature"
            onClick={() => setAdding(true)}
            className={ACTION}
          >
            Add
          </button>
        </span>
      </div>
      {summons.length === 0 && <EmptyNote>None summoned.</EmptyNote>}
      {replace.error && (
        <p role="alert" className="text-error text-row">
          The creature was not dismissed: {replace.error.message}
        </p>
      )}
      <Announcer announced={replace.announced} />
      <AddSummon
        character={character}
        open={adding}
        onClose={() => {
          setAdding(false);
          opener.current?.focus();
        }}
      />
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
    </section>
  );
}
