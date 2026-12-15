import {
  type Ability,
  type CharacterDefinition,
  type CharacterDerived,
  type CharacterState,
  conditionRollEffects,
  derivedValue,
  effectsOnRoll,
  type RollEffectEntry,
  type RollRecord,
} from "@dnd/character";
import { signed } from "./signed.ts";

export type Attack = CharacterDerived["attacks"][number];

/** An attack roll that landed, and the features that have added to it since. */
export type Landed = {
  label: string;
  roll: Pick<RollRecord, "notation" | "total" | "dice" | "modifier" | "critical" | "mode">;
  sources: string[];
};

export type Grip = NonNullable<Attack["grip"]>["held"];

/** What tells one trade from another on a row: a feature offering several names each by its condition. */
export const tradeKey = ({ source, condition }: Attack["options"][number]) =>
  `${source}|${condition}`;

/**
 * The advantage and disadvantage the sheet's conditions put on every attack roll, none until the
 * play `state` loads.
 */
export const heldAttackEffects = (
  state: CharacterState | undefined,
  definition: Pick<CharacterDefinition, "edition" | "houseRules">,
): RollEffectEntry[] => (state ? conditionRollEffects(state, definition, "attack") : []);

/** The advantage and disadvantage on an attack roll with `ability`: the derived block's, then `held`. */
export const attackRollEffects = (
  derived: Pick<CharacterDerived, "rollEffects">,
  held: readonly RollEffectEntry[],
  ability: Ability,
): RollEffectEntry[] => [
  ...effectsOnRoll(derivedValue(derived.rollEffects), { roll: "attack", ability }),
  ...held,
];

/** Dice and the type they deal, where one is named. */
export const dealt = (dice: string, type: string | null | undefined) =>
  type ? `${dice} ${type}` : dice;

/** Dice and modifier as a roll is written, `1d8+3`, the modifier left off at zero. */
export function damageText(damage: NonNullable<Attack["damage"]>): string {
  const modifier = derivedValue(damage.modifier);
  return modifier === 0 ? damage.dice : `${damage.dice}${signed(modifier)}`;
}
