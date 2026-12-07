import type { ItemEffect } from "@dnd/catalog";
import type { CharacterDefinition } from "@dnd/character";
import { useState } from "react";
import { useRolling } from "../../../../hooks/useRolling.ts";
import { TOGGLE_PILL } from "../../../../lib/chipStyles.ts";
import { typedResult } from "../../../../lib/typedRoll.ts";
import { ResultInput } from "../../../ResultInput.tsx";
import { drinkDice } from "./drinkItem.ts";

/**
 * Uses an item's recorded effect on the character: the effect runs and what the use spends is
 * spent. Where Display has rolling off and the effect's amount is rolled, it asks for the total
 * of the dice and `onActivate` hears it.
 */
export function ItemActivate({
  name,
  effect,
  definition,
  busy,
  onActivate,
}: {
  name: string;
  effect: ItemEffect | undefined;
  definition: CharacterDefinition;
  busy: boolean;
  onActivate: (typed?: number) => void;
}) {
  const rolling = useRolling();
  const [entered, setEntered] = useState("");
  const range = !rolling && effect ? drinkDice(effect, definition) : undefined;
  const typed = range && typedResult(entered, range.min, range.max);
  const blocked = busy || (range !== undefined && typed === undefined);
  return (
    <>
      {range && (
        <ResultInput
          label={`${name} result`}
          value={entered}
          onChange={setEntered}
          min={range.min}
          max={range.max}
        />
      )}
      <button
        type="button"
        aria-label={`Activate ${name}`}
        aria-disabled={blocked || undefined}
        onClick={() => {
          if (blocked) return;
          onActivate(typed);
          setEntered("");
        }}
        className={`${TOGGLE_PILL} border-border bg-surface text-ink`}
      >
        Activate
      </button>
    </>
  );
}
