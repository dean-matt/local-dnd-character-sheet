import type { RollRecord } from "@dnd/character";
import { rollDice } from "@dnd/dice";

type Parts = Omit<RollRecord, "type" | "label">;

/** The least and the most `notation`'s dice can total, its flat modifier left out. */
export function diceRange(notation: string): { min: number; max: number; modifier: number } {
  const least = rollDice(notation, { random: () => 0 });
  const most = rollDice(notation, { random: () => 1 - Number.EPSILON });
  return {
    min: least.total - least.modifier,
    max: most.total - most.modifier,
    modifier: most.modifier,
  };
}

/** `diceRange` of `notation`, or undefined where it does not parse, so a render never throws. */
export function tryDiceRange(notation: string) {
  try {
    return diceRange(notation);
  } catch {
    return undefined;
  }
}

/** The whole number `text` holds when it lies in `min` to `max`, else undefined. */
export function typedResult(text: string, min: number, max: number): number | undefined {
  const value = Number(text);
  return text.trim() !== "" && Number.isInteger(value) && value >= min && value <= max
    ? value
    : undefined;
}

/**
 * What `notation` makes of `dice`, the total its dice came to at the table, with its flat
 * modifier added as a roll adds it. Holds no dice, so nothing logs it.
 */
export function typedRoll(notation: string, dice: number): Parts {
  const { modifier } = diceRange(notation);
  return { notation, total: dice + modifier, dice: [], modifier, critical: false };
}
