import type { SpellCastOption } from "@dnd/character";
import { useState } from "react";
import { useRolling } from "../../../../../hooks/useRolling.ts";
import { tryDiceRange, typedResult } from "../../../../../lib/typedRoll.ts";

/**
 * The dice total a player types for a spell that lands on them where Display has rolling off:
 * the range of the dice at the level cast, the text typed and the number it holds, or none
 * while it is blank or out of range. `range` is undefined where there is nothing to type.
 */
export function useCastResult(
  self: boolean,
  option: SpellCastOption | undefined,
  taken: readonly string[],
  typedNotation: (level: number, taken: readonly string[]) => string | undefined,
) {
  const rolling = useRolling();
  const [text, setText] = useState("");
  const notation = !rolling && self && option ? typedNotation(option.level, taken) : undefined;
  const range = notation === undefined ? undefined : tryDiceRange(notation);
  const typed = range && typedResult(text, range.min, range.max);
  return { range, text, setText, typed, waiting: range !== undefined && typed === undefined };
}
