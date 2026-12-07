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

/** The roll logged for a use, or none where the amount is flat or the table takes the maximum. */
type Drunk = { total: number; roll: RollRecord | undefined };

function amountOf(
  name: string,
  { kind, amount }: ItemEffect,
  definition: CharacterDefinition,
): Drunk {
  const flat = flatAmount(amount);
  if (flat !== undefined) return { total: flat, roll: undefined };
  const maximum = maximumRoll(amount);
  if (kind === "heal" && maximum !== undefined && houseRule(definition, "maximumPotionHealing")) {
    return { total: maximum, roll: undefined };
  }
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
 * Throws where the notation does not parse.
 */
export function drunk(
  name: string,
  effect: ItemEffect,
  definition: CharacterDefinition,
  derived: CharacterDerived,
) {
  const amount = amountOf(name, effect, definition);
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
