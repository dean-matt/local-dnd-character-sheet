import type { LimitedUses } from "@dnd/catalog";
import {
  type CharacterDerived,
  type CharacterState,
  refreshedState,
  refreshWords,
} from "@dnd/character";
import { useId } from "react";

/**
 * Restores a spent use of the feature by spending what its restore costs, a die, slot, point or
 * use, in the same state write. It sits on the feature's main count and is disabled, with the
 * reason, where nothing is spent or the cost cannot be paid.
 */
export function RefreshButton({
  derived,
  stored,
  name,
  source,
  uses,
  writing,
  onRefresh,
}: {
  derived: CharacterDerived;
  stored: CharacterState;
  name: string;
  source: string;
  uses: LimitedUses;
  writing: boolean;
  onRefresh: (state: CharacterState, announcement: string) => Promise<boolean>;
}) {
  const reasonId = useId();
  const refresh = derived.refreshes.find(
    (each) => each.feature.name === name && each.feature.source === source,
  );
  if (!refresh || uses.part !== undefined) return null;

  const refreshed = refreshedState(derived, stored, refresh);
  const cost = refreshWords(refresh);
  const disabled = writing || "refused" in refreshed;
  return (
    <>
      <button
        type="button"
        aria-label={`Restore ${name} with ${cost}`}
        title={"refused" in refreshed ? refreshed.refused : `Restore a use, spending ${cost}`}
        aria-disabled={disabled}
        aria-describedby={"refused" in refreshed ? reasonId : undefined}
        onClick={() =>
          !disabled && onRefresh(refreshed.state, `${name}: restored a use, spending ${cost}.`)
        }
        className="h-6 rounded-control border border-border bg-surface px-2 font-semibold text-label hover:bg-subtle aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
      >
        Restore for {cost}
      </button>
      {"refused" in refreshed && (
        <span id={reasonId} className="text-label text-muted">
          {refreshed.refused}
        </span>
      )}
    </>
  );
}
