import type { RestLength } from "@dnd/character";
import { useState } from "react";
import { useRolling } from "../../../hooks/useRolling.ts";
import { typedResult } from "../../../lib/typedRoll.ts";
import {
  type ChargedItem,
  enteredRecharge,
  type RolledRecharge,
  rechargeDice,
  rechargeOf,
} from "./restChanges.ts";

/**
 * What a long rest returns each of `items`. A recharge that prints a roll is rolled as the
 * dialog opens and used while rolling is on, or, where Display has rolling off, takes the dice
 * total typed in `results`; `waiting` is true while one is missing or out of range.
 */
export function useRecharges(length: RestLength, items: readonly ChargedItem[]) {
  const rolling = useRolling();
  const [rolled] = useState<RolledRecharge[]>(() =>
    length === "long" ? items.map(rechargeOf) : [],
  );
  const [values, setValues] = useState<Readonly<Record<string, string>>>({});
  const typing = length === "long" && !rolling;
  const recharges = typing
    ? items.map((item) => enteredRecharge(item, values[item.id] ?? ""))
    : rolled;
  const waiting =
    typing &&
    items.some((item) => {
      const range = rechargeDice(item);
      return range && typedResult(values[item.id] ?? "", range.min, range.max) === undefined;
    });
  return {
    recharges,
    waiting,
    typing,
    values,
    onChange: (id: string, value: string) => setValues({ ...values, [id]: value }),
  };
}
