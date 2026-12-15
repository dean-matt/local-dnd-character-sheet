import type { CharacterDerived } from "@dnd/character";
import { Lock } from "lucide-react";
import type { ReactNode } from "react";
import { useCharacterState } from "../../hooks/useCharacterState.ts";
import { TOGGLE_PILL } from "../../lib/chipStyles.ts";
import { type FormSpell, formCastLock } from "../../lib/formLimits.ts";
import { Popover } from "../Popover.tsx";
import { NoteColumn } from "./NoteColumn.tsx";

/**
 * The Cast control `children` render, or, while a form rules out casting the spell `name`, a dimmed
 * Cast of it behind a lock that states the reason on hover or focus. `beastSpells` lifts the lock
 * for the spells it allows in a Wild Shape.
 */
export function LockedCast({
  characterId,
  name,
  spell,
  beastSpells,
  children,
}: {
  characterId: string;
  name: string;
  spell: FormSpell;
  beastSpells: CharacterDerived["beastSpells"];
  children: ReactNode;
}) {
  const state = useCharacterState(characterId);
  const reason = state.data && formCastLock(state.data.state, beastSpells, spell);
  if (!reason) return children;
  return (
    <Popover
      trigger={
        <span
          className={`${TOGGLE_PILL} inline-flex cursor-not-allowed items-center gap-1 border-border bg-surface text-muted`}
        >
          <Lock aria-hidden="true" size={10} />
          Cast
        </span>
      }
      triggerLabel={`Cast ${name}, ${reason}`}
      label={`Cast ${name}`}
      wide
    >
      <NoteColumn title="Locked">
        <p>{reason}</p>
      </NoteColumn>
    </Popover>
  );
}
