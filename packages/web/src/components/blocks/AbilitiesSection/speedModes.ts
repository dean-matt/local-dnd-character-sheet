import { type CharacterDerived, characterDerivedSchema, type Derived } from "@dnd/character";

export type Speed = CharacterDerived["speed"]["computed"];

export const MODES = ["walk", "burrow", "climb", "fly", "swim"] as const;
export type Mode = (typeof MODES)[number];

export const MODE_SCHEMA = characterDerivedSchema.shape.speed.shape.computed.shape;

/**
 * One mode of the speed as a derived number of its own. The block holds one manual object
 * for every mode, so a mode counts as overridden only where it differs from its computed
 * value; typing that value back clears the mode's key rather than pinning it unmarked. A
 * mode a whole-speed override leaves out reads as its computed value.
 */
export function modeOf(speed: Derived<Speed>, mode: Mode): Derived<number | undefined> {
  const computed = speed.computed[mode];
  const manual = speed.manual?.[mode];
  return { computed, manual: manual === undefined || manual === computed ? null : manual };
}
