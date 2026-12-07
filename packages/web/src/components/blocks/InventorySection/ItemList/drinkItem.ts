import type { ItemEffect } from "@dnd/catalog";
import {
  type CharacterDefinition,
  type CharacterDerived,
  type CharacterState,
  flatAmount,
  houseRule,
  maximumRoll,
  type RollRecord,
  turnMarkSpent,
} from "@dnd/character";
import { rollDice } from "@dnd/dice";
import { landedOnSelf } from "../../../../lib/castRolls.ts";
import { tryDiceRange, typedRoll } from "../../../../lib/typedRoll.ts";

/** The roll logged for a use, or none where the amount is flat or the table takes the maximum. */
type Drunk = { total: number; roll: RollRecord | undefined };

/** The maximum a use takes where the table's house rule says so, else undefined. */
function takenAtMaximum({ kind, amount }: ItemEffect, definition: CharacterDefinition) {
  const maximum = maximumRoll(amount);
  return kind === "heal" && maximum !== undefined && houseRule(definition, "maximumPotionHealing")
    ? maximum
    : undefined;
}

/** The range of the dice a player types in place of rolling a use, or undefined where it rolls none. */
export function drinkDice(effect: ItemEffect, definition: CharacterDefinition) {
  if (flatAmount(effect.amount) !== undefined || takenAtMaximum(effect, definition) !== undefined) {
    return undefined;
  }
  return tryDiceRange(effect.amount);
}

function amountOf(
  name: string,
  effect: ItemEffect,
  definition: CharacterDefinition,
  typed: number | undefined,
): Drunk {
  const { kind, amount } = effect;
  const flat = flatAmount(amount);
  if (flat !== undefined) return { total: flat, roll: undefined };
  const maximum = takenAtMaximum(effect, definition);
  if (maximum !== undefined) return { total: maximum, roll: undefined };
  if (typed !== undefined) return { total: typedRoll(amount, typed).total, roll: undefined };
  const rolled = rollDice(amount);
  return {
    total: rolled.total,
    roll: {
      type: kind === "heal" ? "healing" : "temporary-hp",
      label: name,
      origin: name,
      notation: rolled.notation,
      total: rolled.total,
      dice: rolled.dice,
      modifier: rolled.modifier,
      critical: rolled.critical,
    },
  };
}

/**
 * What using `name` does to the character: its amount rolled, or the maximum where the
 * table's house rule takes it, landed on `state`, and the action or bonus action spent: the 2024
 * rules print a bonus action, the 2014 an action.
 * `typed` is the total of its dice the player typed in place of rolling them, which logs nothing.
 * Throws where the notation does not parse.
 */
export function drunk(
  name: string,
  effect: ItemEffect,
  definition: CharacterDefinition,
  derived: CharacterDerived,
  typed?: number,
) {
  const amount = amountOf(name, effect, definition, typed);
  return {
    roll: amount.roll,
    after: (state: CharacterState) => {
      const landed = landedOnSelf(derived, state, effect.kind, amount.total);
      const mark =
        definition.edition === "one" || houseRule(definition, "potionBonusAction")
          ? "bonusAction"
          : "action";
      return {
        state: turnMarkSpent(landed.state, mark),
        said: `Activated ${name}, ${landed.said}`,
      };
    },
  };
}
