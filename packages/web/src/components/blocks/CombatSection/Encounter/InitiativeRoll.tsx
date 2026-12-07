import type { RollEffectEntry, RollOption } from "@dnd/character";
import { useState } from "react";
import { useRolling } from "../../../../hooks/useRolling.ts";
import { typedResult } from "../../../../lib/typedRoll.ts";
import { ResultInput } from "../../../ResultInput.tsx";
import { RollEffectChip } from "../../RollEffectChip.tsx";
import { InitiativeOptions } from "./InitiativeOptions.tsx";

/**
 * The control that sets the initiative: a button that rolls it, with the bonuses a feature
 * offers and the advantage on it, or, where Display has rolling off, the total rolled at the
 * table and a button that sets it. `onRoll` hears that total in place of a roll.
 */
export function InitiativeRoll({
  set,
  busy,
  className,
  options,
  taken,
  onTaken,
  effects,
  onRoll,
}: {
  /** Whether an initiative is already set. */
  set: boolean;
  busy: boolean;
  className: string;
  options: readonly RollOption[];
  taken: readonly string[];
  onTaken: (taken: string[]) => void;
  effects: readonly RollEffectEntry[];
  onRoll: (typed?: number) => Promise<void>;
}) {
  const rolling = useRolling();
  const [entered, setEntered] = useState("");
  const typed = rolling ? undefined : typedResult(entered, -10, 60);
  const blocked = busy || (!rolling && typed === undefined);
  const words = rolling
    ? { first: "Roll initiative", again: "Reroll initiative" }
    : { first: "Set initiative", again: "Change initiative" };
  return (
    <>
      {!rolling && (
        <ResultInput
          label="Initiative total"
          value={entered}
          onChange={setEntered}
          min={-10}
          max={60}
          placeholder="Total"
        />
      )}
      <button
        type="button"
        aria-disabled={blocked}
        onClick={async () => {
          if (blocked) return;
          await onRoll(typed);
          setEntered("");
        }}
        className={className}
      >
        {set ? words.again : words.first}
      </button>
      {rolling && <InitiativeOptions options={options} taken={taken} onTaken={onTaken} />}
      {rolling && <RollEffectChip roll="Initiative" effects={effects} />}
    </>
  );
}
