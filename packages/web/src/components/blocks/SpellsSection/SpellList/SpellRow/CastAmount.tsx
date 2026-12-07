import { ResultInput } from "../../../../ResultInput.tsx";
import type { useCastResult } from "./useCastResult.ts";

/** Where Display has rolling off, the field for the dice total of the amount that lands on the character. */
export function CastAmount({
  selfEffect,
  amount,
}: {
  selfEffect: "heal" | "tempHp" | undefined;
  amount: ReturnType<typeof useCastResult>;
}) {
  if (!amount.range) return null;
  const what = selfEffect === "heal" ? "Healing" : "Temporary hit points";
  return (
    <span className="flex items-center gap-2 text-row">
      <ResultInput
        label={`${what} dice result`}
        value={amount.text}
        onChange={amount.setText}
        min={amount.range.min}
        max={amount.range.max}
      />
      {what} rolled, dice only
    </span>
  );
}
