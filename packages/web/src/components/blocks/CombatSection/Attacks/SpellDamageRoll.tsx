import { Dices } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { useRollAndRecord } from "../../../../hooks/useRollAndRecord.ts";
import { useRollingFor } from "../../../../hooks/useRollingFor.ts";
import { ROLL_FACE } from "../../../../lib/rollFace.ts";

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
 * The button is unavailable from the first roll until the last settles. A `face` draws the
 * button as the damage it rolls, and stays as text where nothing records the roll.
 */
export function SpellDamageRoll({
  label,
  origin,
  rolls,
  critical,
  onRolled,
  face,
}: {
  label: string;
  origin: string;
  rolls: readonly DamageRoll[];
  critical: boolean;
  onRolled: () => void;
  face?: ReactNode;
}) {
  const characterId = useRollingFor();
  const { roll } = useRollAndRecord(characterId ?? "");
  const [heard, setHeard] = useState("");
  const [busy, setBusy] = useState(false);
  // A second click can land before the first one's render marks the button busy.
  const running = useRef(false);
  if (characterId === null)
    return face ? <span className="inline-flex items-center gap-1">{face}</span> : null;

  function settle() {
    running.current = false;
    setBusy(false);
  }

  // Each roll starts once the last settles: a mutation calls back for its latest call alone.
  function rollFrom(index: number, said: readonly string[]) {
    const next = rolls[index];
    if (!next) {
      setHeard(`${label}${critical ? " as a critical hit" : ""}: ${said.join(", ")}`);
      settle();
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
    if (failed) {
      setHeard(`${label}: ${failed.message}`);
      settle();
    }
  }

  return (
    <>
      <button
        type="button"
        aria-disabled={busy || undefined}
        onClick={() => {
          if (running.current) return;
          running.current = true;
          setBusy(true);
          setHeard("");
          rollFrom(0, []);
        }}
        aria-label={`Roll ${label}`}
        title={`Roll ${label}`}
        className={
          face
            ? ROLL_FACE
            : "flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-control text-muted hover:bg-subtle hover:text-ink aria-disabled:cursor-wait aria-disabled:opacity-50"
        }
      >
        {face ?? <Dices size={14} aria-hidden="true" />}
      </button>
      <span role="status" className="sr-only">
        {heard}
      </span>
    </>
  );
}
