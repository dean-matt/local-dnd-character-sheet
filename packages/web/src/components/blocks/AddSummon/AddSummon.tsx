import {
  type CharacterRecord,
  type ContentRef,
  type Summon,
  summonName,
  withSummon,
} from "@dnd/character";
import { type ReactNode, type RefObject, useRef, useState } from "react";
import { useAnnouncedStateWrite } from "../../../hooks/useAnnouncedStateWrite.ts";
import { Announcer } from "../../Announcer.tsx";
import { SummonDialog } from "./SummonDialog.tsx";

/**
 * A button that opens the summon dialog, with `spell` chosen where one is given, and summons the
 * creature picked in one state write and one undo entry. Focus returns to the button once the
 * dialog closes; `ref`, where given, is the button's, for a caller that moves focus to it.
 */
export function AddSummon({
  character,
  spell,
  label,
  className,
  children,
  ref,
}: {
  character: CharacterRecord;
  spell?: ContentRef;
  label: string;
  className: string;
  children: ReactNode;
  ref?: RefObject<HTMLButtonElement | null>;
}) {
  const replace = useAnnouncedStateWrite(character.id);
  const [open, setOpen] = useState(false);
  const own = useRef<HTMLButtonElement>(null);
  const opener = ref ?? own;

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

  return (
    <>
      <button
        ref={opener}
        type="button"
        aria-label={label}
        onClick={() => setOpen(true)}
        className={className}
      >
        {children}
      </button>
      <Announcer announced={replace.announced} />
      {open && (
        <SummonDialog
          character={character}
          spell={spell}
          busy={replace.writing}
          error={replace.error ? `The creature was not added: ${replace.error.message}` : undefined}
          onAdd={add}
          onClose={close}
        />
      )}
    </>
  );
}
