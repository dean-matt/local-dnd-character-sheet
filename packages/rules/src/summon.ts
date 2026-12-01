import { ABILITY_LABEL, type Ability } from "./core.ts";
import { assertInteger } from "./integer.ts";
import { type Breakdown, breakdown } from "./term.ts";

/**
 * A class-summoned creature's hit points as its stat block prints them, such as "2 + your
 * Intelligence modifier + five times your artificer level": `base` where it is not 0, then the
 * modifier of `ability` where the block adds one, then `perLevel` for each level in the class.
 */
export function summonHitPoints<Ref = unknown>(
  base: number,
  perLevel: number,
  classLevel: number,
  ability?: { ability: Ability; modifier: number },
): Breakdown<Ref> {
  assertInteger("A summon's base hit points", base);
  assertInteger("A summon's hit points per level", perLevel);
  if (!Number.isInteger(classLevel) || classLevel < 1) {
    throw new RangeError(`A class level is an integer of at least 1, got ${classLevel}`);
  }
  return breakdown([
    ...(base === 0 ? [] : [{ label: "Base", value: base }]),
    ...(ability ? [{ label: ABILITY_LABEL[ability.ability], value: ability.modifier }] : []),
    { label: `${perLevel} per class level`, value: perLevel * classLevel },
  ]);
}
