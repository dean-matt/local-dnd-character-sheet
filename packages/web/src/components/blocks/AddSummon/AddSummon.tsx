import {
  type CharacterRecord,
  type ContentRef,
  type Summon,
  summonName,
  withSummon,
} from "@dnd/character";
import { useAnnouncedStateWrite } from "../../../hooks/useAnnouncedStateWrite.ts";
import { Announcer } from "../../Announcer.tsx";
import { SummonDialog } from "./SummonDialog.tsx";

/**
 * The summon dialog while `open`, starting on `spell` cast at `level` where given, and the write
 * that summons the creature picked: one state write and one undo entry of its own. `onClose`
 * runs once the dialog closes, cancelled or added; the caller moves focus there.
 */
export function AddSummon({
  character,
  open,
  spell,
  level,
  onClose,
}: {
  character: CharacterRecord;
  open: boolean;
  spell?: ContentRef | undefined;
  level?: number | undefined;
  onClose: () => void;
}) {
  const replace = useAnnouncedStateWrite(character.id);

  function close() {
    replace.reset();
    onClose();
  }

  async function add(summon: Summon) {
    if (
      await replace.write((latest) => withSummon(latest, summon), `${summonName(summon)} summoned.`)
    )
      close();
  }

  return (
    <>
      <Announcer announced={replace.announced} />
      {open && (
        <SummonDialog
          character={character}
          spell={spell}
          level={level}
          busy={replace.writing}
          error={replace.error ? `The creature was not added: ${replace.error.message}` : undefined}
          onAdd={add}
          onClose={close}
        />
      )}
    </>
  );
}
