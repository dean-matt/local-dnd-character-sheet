import { ResultInput } from "../../../components/ResultInput.tsx";
import { type ChargedItem, rechargeDice } from "./restChanges.ts";
import type { useRecharges } from "./useRecharges.ts";

/**
 * Where Display has rolling off, the field for the dice total each item whose recharge prints
 * a roll returns, since the long rest cannot roll it.
 */
export function RechargeResults({
  items,
  entering: { typing, values, onChange },
  done,
}: {
  items: readonly ChargedItem[];
  entering: Pick<ReturnType<typeof useRecharges>, "typing" | "values" | "onChange">;
  /** Whether the rest has been taken, which has nothing left to type. */
  done: boolean;
}) {
  if (!typing || done) return null;
  return items.map((item) => {
    const range = rechargeDice(item);
    if (!range) return null;
    return (
      <span key={item.id} className="flex items-center gap-2 text-row">
        <ResultInput
          label={`${item.name} recharge result`}
          value={values[item.id] ?? ""}
          onChange={(value) => onChange(item.id, value)}
          min={range.min}
          max={range.max}
        />
        {item.name} recharge rolled
      </span>
    );
  });
}
