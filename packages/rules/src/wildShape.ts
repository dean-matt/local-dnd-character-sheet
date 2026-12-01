/** What a 2014 Wild Shape lets a druid become: the highest challenge rating, and whether a swimming or flying beast is allowed. */
export type BeastShapeLimits = { maxCr: number; swim: boolean; fly: boolean };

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

/** Whether a beast of challenge rating `cr`, swimming or flying as stated, fits `limits`. */
export const beastShapeAllowed = (
  limits: BeastShapeLimits,
  beast: { cr: number; swim: boolean; fly: boolean },
) => beast.cr <= limits.maxCr && (limits.swim || !beast.swim) && (limits.fly || !beast.fly);
