import { rollDice } from "@dnd/dice";
import { useState } from "react";
import { ResultInput } from "../../components/ResultInput.tsx";
import { useRolling } from "../../hooks/useRolling.ts";
import { diceRange, typedResult } from "../../lib/typedRoll.ts";

export interface GoldAlternativeFieldProps {
  gold: { dice: string; multiplier: number };
  /** The gold pieces rolled, or `undefined` while the equipment is taken instead. */
  taken: number | undefined;
  onTake: (gp: number | undefined) => void;
}

/**
 * A classic class's gold in place of the class's and the background's equipment, rolled when
 * taken, or taken from the dice total typed where Display has rolling off.
 */
export function GoldAlternativeField({ gold, taken, onTake }: GoldAlternativeFieldProps) {
  const rolling = useRolling();
  const [entered, setEntered] = useState("");
  const range = diceRange(gold.dice);
  const typed = typedResult(entered, range.min, range.max);
  return (
    <div className="flex flex-col gap-1">
      <label className="flex items-center gap-2 text-body">
        <input
          type="checkbox"
          checked={taken !== undefined}
          disabled={!rolling && taken === undefined && typed === undefined}
          onChange={() => {
            if (taken !== undefined) return onTake(undefined);
            const dice = rolling ? rollDice(gold.dice).total : typed;
            if (dice !== undefined) onTake(dice * gold.multiplier);
          }}
        />
        Take {gold.dice}
        {gold.multiplier > 1 && ` × ${gold.multiplier}`} gp instead of the class's and the
        background's equipment
      </label>
      {!rolling && taken === undefined && (
        <ResultInput
          label={`${gold.dice} result`}
          value={entered}
          onChange={setEntered}
          min={range.min}
          max={range.max}
        />
      )}
      {taken !== undefined && <p className="text-muted text-row">Rolled {taken} gp.</p>}
    </div>
  );
}
