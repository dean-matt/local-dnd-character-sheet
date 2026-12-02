import { Lock } from "lucide-react";
import type { ReactNode } from "react";
import { useCharacterState } from "../../../../../hooks/useCharacterState.ts";
import { TOGGLE_PILL } from "../../../../../lib/chipStyles.ts";
import { formCastLock } from "../../../../../lib/formLimits.ts";
import { Popover } from "../../../../Popover.tsx";

/**
 * The Cast control `children` render, or, while a form holds the character, a dimmed Cast of the
 * spell `name` behind a lock that states the reason on hover or focus.
 */
export function LockedCast({
  characterId,
  name,
  children,
}: {
  characterId: string;
  name: string;
  children: ReactNode;
}) {
  const state = useCharacterState(characterId);
  const reason = state.data && formCastLock(state.data.state);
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
