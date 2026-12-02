import type { SheetSpell } from "@dnd/catalog";
import type { CharacterDerived } from "@dnd/character";
import { Lock } from "lucide-react";
import type { ReactNode } from "react";
import { useCharacterState } from "../../../../../hooks/useCharacterState.ts";
import { TOGGLE_PILL } from "../../../../../lib/chipStyles.ts";
import { formCastLock } from "../../../../../lib/formLimits.ts";
import { Popover } from "../../../../Popover.tsx";

/**
 * The Cast control `children` render, or, while a form rules out casting `spell`, a dimmed Cast of
 * it behind a lock that states the reason on hover or focus. `beastSpells` lifts the lock for the
 * spells it allows in a Wild Shape.
 */
export function LockedCast({
  characterId,
  spell,
  beastSpells,
  children,
}: {
  characterId: string;
  spell: Extract<SheetSpell, { resolved: true }>;
  beastSpells: CharacterDerived["beastSpells"];
  children: ReactNode;
}) {
  const { name } = spell;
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
    >
      <span className="text-row">{reason}</span>
    </Popover>
  );
}
