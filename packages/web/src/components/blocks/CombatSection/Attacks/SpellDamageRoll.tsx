import { Dices } from "lucide-react";
import { useState } from "react";
import { useRollAndRecord } from "../../../../hooks/useRollAndRecord.ts";
import { useRollingFor } from "../../../../hooks/useRollingFor.ts";

type DamageRoll = {
  label: string;
  notation: string;
  terms: { source: string; value: number }[];
  beam?: number;
};

/**
 * Rolls a spell's damage under `label`: each of `rolls` in turn, one for each beam, recorded
 * under its own label; nothing where no character's sheet is open to record to or Display has
 * rolling off. `critical` doubles the dice of every roll. Its status region speaks each total,
 * and says so of a roll that could not be logged. `onRolled` hears once the last roll settles.
 */
export function SpellDamageRoll({
  label,
  origin,
  rolls,
  critical,
  onRolled,
}: {
  label: string;
  origin: string;
  rolls: readonly DamageRoll[];
  critical: boolean;
  onRolled: () => void;
}) {
  const characterId = useRollingFor();
  const { roll } = useRollAndRecord(characterId ?? "");
  const [heard, setHeard] = useState("");
  if (characterId === null) return null;

  // Each roll starts once the last settles: a mutation calls back for its latest call alone.
  function rollFrom(index: number, said: readonly string[]) {
    const next = rolls[index];
    if (!next) {
      setHeard(`${label}${critical ? " as a critical hit" : ""}: ${said.join(", ")}`);
      onRolled();
      return;
    }
    const failed = roll(
      next.notation,
      {
        label: next.label,
        type: "spell-damage",
        origin,
        critical,
        ...(next.terms.length > 0 && { terms: next.terms }),
      },
      (rolled, logged) => {
        const total = `${rolled.total}${logged ? "" : ", not logged"}`;
        rollFrom(index + 1, [
          ...said,
          next.beam === undefined ? total : `beam ${next.beam} ${total}`,
        ]);
      },
    );
    if (failed) setHeard(`${label}: ${failed.message}`);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setHeard("");
          rollFrom(0, []);
        }}
        aria-label={`Roll ${label}`}
        title={`Roll ${label}`}
        className="flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-control text-muted hover:bg-subtle hover:text-ink"
      >
        <Dices size={14} aria-hidden="true" />
      </button>
      <span role="status" className="sr-only">
        {heard}
      </span>
    </>
  );
}
