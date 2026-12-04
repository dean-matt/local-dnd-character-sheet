import { SIZES, type Size } from "./carrying.ts";

/**
 * The beasts a 2014 feature allows, such as what Wild Shape lets a druid become: the highest
 * challenge rating, whether a swimming or flying beast is allowed, and the largest size where
 * the feature caps one, as Ranger's Companion caps it at Medium.
 */
export type BeastShapeLimits = { maxCr: number; swim: boolean; fly: boolean; maxSize?: Size };

/**
 * The Beast Shapes table at `druidLevel`, null below 2nd level. `circleForms` reads the Circle
 * of the Moon's column instead: a rating of 1 from 2nd level, then the druid level divided by
 * 3, rounded down, from 6th; the swimming and flying limits stay the table's.
 */
export function beastShapeLimits(
  druidLevel: number,
  circleForms: boolean,
): BeastShapeLimits | null {
  if (druidLevel < 2) return null;
  const maxCr = circleForms
    ? Math.max(1, Math.floor(druidLevel / 3))
    : druidLevel >= 8
      ? 1
      : druidLevel >= 4
        ? 1 / 2
        : 1 / 4;
  return { maxCr, swim: druidLevel >= 4, fly: druidLevel >= 8 };
}

/**
 * What a 2024 Wild Shape allows at `druidLevel`, null below 2nd level: the beast limits, how many
 * forms the druid knows, and the temporary hit points a shape grants. The rating is 1/4, 1/2
 * from 4th level and 1 from 8th, where flying beasts open too; swimming is never barred. Circle
 * Forms reads the rating as the druid level divided by 3, rounded down, and the temporary hit
 * points as three times the level.
 */
export function wildShapeForms(
  druidLevel: number,
  circleForms: boolean,
): (BeastShapeLimits & { known: number; temporary: number }) | null {
  if (druidLevel < 2) return null;
  const maxCr = circleForms
    ? Math.floor(druidLevel / 3)
    : druidLevel >= 8
      ? 1
      : druidLevel >= 4
        ? 1 / 2
        : 1 / 4;
  return {
    maxCr,
    swim: true,
    fly: druidLevel >= 8,
    known: druidLevel >= 8 ? 8 : druidLevel >= 4 ? 6 : 4,
    temporary: circleForms ? 3 * druidLevel : druidLevel,
  };
}

/** Whether a beast of challenge rating `cr` and size `size`, swimming or flying as stated, fits `limits`. */
export const beastShapeAllowed = (
  limits: BeastShapeLimits,
  beast: { cr: number; size: Size; swim: boolean; fly: boolean },
) =>
  beast.cr <= limits.maxCr &&
  (limits.swim || !beast.swim) &&
  (limits.fly || !beast.fly) &&
  (limits.maxSize === undefined || SIZES.indexOf(beast.size) <= SIZES.indexOf(limits.maxSize));

/**
 * `amount` damage against a 2014 form with hit points of its own, such as Wild Shape's or
 * Polymorph's. Temporary hit points take it first, then the form's `current`; at 0 the creature
 * reverts, and `excess` is the damage past the form that carries over to its normal form's hit
 * points, 0 while the form stands.
 */
export function formDamage(
  hitPoints: { current: number; temporary: number },
  amount: number,
): { hitPoints: { current: number; temporary: number }; excess: number } {
  if (!Number.isInteger(amount) || amount < 0) {
    throw new RangeError(`An amount of damage is 0 or more, got ${amount}`);
  }
  const absorbed = Math.min(hitPoints.temporary, amount);
  const through = amount - absorbed;
  return {
    hitPoints: {
      current: Math.max(0, hitPoints.current - through),
      temporary: hitPoints.temporary - absorbed,
    },
    excess: Math.max(0, through - hitPoints.current),
  };
}
