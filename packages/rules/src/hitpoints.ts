/**
 * The hit point maximum, and the dice behind it.
 *
 * Every read sums the per-level list rather than adjusting the maximum by a delta,
 * because a Constitution modifier moves every level's contribution at once. A sheet
 * that adds the difference to the current maximum loses the levels whose rolls it no
 * longer knows.
 */

import type { Edition } from "./edition.ts";
import { assertInteger } from "./integer.ts";
import { type Breakdown, breakdown } from "./term.ts";

export const HIT_DICE = [6, 8, 10, 12] as const;

export type HitDie = (typeof HIT_DICE)[number];

/**
 * One level's hit die, and the gain taken in place of the fixed value: a roll, or a number
 * the table chose. Any whole-number gain counts as given, even one the die cannot make.
 */
export type HitPointLevel = {
  die: HitDie;
  rolled?: number;
  /** The player typed `rolled`; without it, a gain within the die's range reads as a roll. */
  typed?: true;
};

/** The fixed value a class table prints, which is the die's average rounded up. */
export function averageHitPoints(die: HitDie): number {
  assertHitDie(die);
  return Math.floor(die / 2) + 1;
}

function assertHitDie(die: number): asserts die is HitDie {
  if (!HIT_DICE.includes(die as HitDie)) {
    throw new RangeError(`Hit die must be one of ${HIT_DICE.join(", ")}, got ${die}`);
  }
}

function faceRolled(level: HitPointLevel, isFirstLevel: boolean): number {
  assertHitDie(level.die);
  // Checked even where the first level discards it, so a corrupt stored gain cannot
  // round-trip at the one position that ignores it.
  if (level.rolled !== undefined && !Number.isInteger(level.rolled)) {
    throw new RangeError(`A hit point gain is a whole number, got ${level.rolled}`);
  }
  if (isFirstLevel) {
    return level.die;
  }
  return level.rolled ?? averageHitPoints(level.die);
}

type HitPointSource = "highest" | "average" | "rolled" | "typed";

/** Where a level's hit points come from; a gain the die cannot roll, or one marked `typed`, was typed. */
export function hitPointSource(level: HitPointLevel, isFirstLevel: boolean): HitPointSource {
  if (isFirstLevel) return "highest";
  if (level.rolled === undefined) return "average";
  return level.typed || level.rolled > level.die || level.rolled < 1 ? "typed" : "rolled";
}

/**
 * Levels in the order they were taken. The first takes its die's highest face and
 * ignores any roll on it, because 5e grants level 1 hit points once, to the class
 * the character started as.
 *
 * A level contributes at least 1, so a punishing Constitution modifier stalls the
 * maximum rather than reducing it. One term per level, its label naming the face and the
 * Constitution modifier folded into it.
 */
export function maxHitPoints<Ref = unknown>(
  levels: readonly HitPointLevel[],
  constitutionModifier: number,
): Breakdown<Ref> {
  if (levels.length === 0) {
    throw new RangeError("A character has at least one level");
  }
  return breakdown(
    levels.map((level, index) => {
      const face = faceRolled(level, index === 0);
      const source = hitPointSource(level, index === 0);
      const con = `${constitutionModifier < 0 ? "-" : "+"}${Math.abs(constitutionModifier)}`;
      const value = Math.max(1, face + constitutionModifier);
      const floor = value === face + constitutionModifier ? "" : " (min 1)";
      return {
        label: `Level ${index + 1}: d${level.die} ${source} ${face} ${con} Con${floor}`,
        value,
      };
    }),
  );
}

/**
 * The most hit dice a long rest returns, given how many each die size totals —
 * the caller recovers the lesser of this and the dice spent, and picks the sizes.
 *
 * Totals and never the dice left unspent, because the rest is a fraction of what
 * the character has rather than of what is on the sheet right now. Every size at
 * once for the same reason: the 2014 rest halves the character's dice and not each
 * size's, so a d10 pool and a d6 pool of one die each return one die between them
 * where halving them apart would return two. The 2024 rest returns every die.
 */
export function hitDiceRecovered(totalsPerDie: readonly number[], edition: Edition): number {
  const total = totalsPerDie.reduce((sum, dice) => {
    if (!Number.isInteger(dice) || dice < 0) {
      throw new RangeError(`A hit dice pool holds 0 or more dice, got ${dice}`);
    }
    return sum + dice;
  }, 0);
  if (edition === "one" || total === 0) {
    return total;
  }
  return Math.max(1, Math.floor(total / 2));
}

/**
 * What one spent hit die regains: the roll plus the Constitution modifier, never below 0 in
 * the 2014 rules and never below 1 in the 2024 rules, nor below the `floor` a feature sets,
 * plus the `bonus` a feature adds beyond that minimum.
 */
export function hitDieHealing(
  roll: number,
  modifier: number,
  edition: Edition,
  floor = 0,
  bonus = 0,
): number {
  assertInteger("A hit die roll", roll);
  assertInteger("A Constitution modifier", modifier);
  assertInteger("A hit die bonus", bonus);
  return Math.max(edition === "one" ? 1 : 0, floor, roll + modifier) + bonus;
}
