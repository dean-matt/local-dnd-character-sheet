/** A feature's effect the player starts and ends, held by the feature's name in the state's `activeEffects`. */

import type { CharacterDefinition } from "./definition.ts";
import type { EffectEnd } from "./featureMechanics.ts";
import { itemActivation } from "./itemActivations.ts";
import { entryKey } from "./keys.ts";
import type { ContentRef, EntryRef } from "./refs.ts";
import { ongoingEffectOf } from "./spellOngoingEffects.ts";
import type { CharacterState } from "./state.ts";

type Effects = Pick<CharacterState, "activeEffects"> &
  Partial<Pick<CharacterState, "encounter" | "conditions" | "customConditions">>;

/** The name a rage goes by in the state's `activeEffects`. */
export const RAGE = "Rage";

/**
 * The name Vex's advantage goes by in the state's `activeEffects`, from the marked hit until the
 * next attack roll that takes it.
 */
export const VEX = "Vex";

/** An effect that ends once this many rounds of an encounter have passed since it started. */
export type EffectDuration = { name: string; rounds: number };

/**
 * The durations of the running-effect names, a rage's by the edition: a 2014 rage lasts 1
 * minute, and a 2024 one holds for up to 10 minutes of being kept up each turn, which the sheet
 * does not track. A feature with no duration in rounds is left out.
 *
 * Vex lasts to the end of the character's next turn. The sheet counts rounds, not turns, so it
 * ends as the round after next begins, standing through the turns that follow the character's
 * next one; tracking turn order is the way out.
 */
export const effectDurations = (
  edition: CharacterDefinition["edition"],
  startable: readonly { name: string; rounds?: number }[],
): EffectDuration[] => [
  { name: RAGE, rounds: edition === "classic" ? 10 : 100 },
  { name: VEX, rounds: 2 },
  ...startable.flatMap(({ name, rounds }) => (rounds === undefined ? [] : [{ name, rounds }])),
];

export const effectRunning = (state: Effects, name: string) =>
  state.activeEffects.some((effect) => effect.name === name);

/**
 * The state with the effect begun, in the encounter round it began in where one runs, and the
 * spell cast on the character that began it where `spell` is given; a running one is unchanged.
 */
export const effectStarted = <S extends Effects>(state: S, name: string, spell?: EntryRef): S =>
  effectBegun(state, name, spell && { spell });

/** The state with the effect begun by using `item`, as `effectStarted` begins one a spell started; a running one is unchanged. */
export const itemEffectStarted = <S extends Effects>(state: S, name: string, item: ContentRef): S =>
  effectBegun(state, name, { item });

const effectBegun = <S extends Effects>(
  state: S,
  name: string,
  by: { spell: EntryRef } | { item: ContentRef } | undefined,
): S =>
  effectRunning(state, name)
    ? state
    : {
        ...state,
        activeEffects: [
          ...state.activeEffects,
          { name, ...by, ...(state.encounter && { round: state.encounter.round }) },
        ],
      };

/**
 * The rounds the running effect has left of `rounds`, or null where it is not running, began
 * outside an encounter or has no encounter running, which leaves it until the player ends it.
 */
export function effectRoundsLeft(state: Effects, name: string, rounds: number): number | null {
  const started = state.activeEffects.find((effect) => effect.name === name)?.round;
  if (started === undefined || !state.encounter) return null;
  return Math.max(0, started + rounds - state.encounter.round);
}

/** The state with each effect of `durations` that has run its rounds ended. */
export const effectsLapsed = <S extends Effects>(
  state: S,
  durations: readonly EffectDuration[],
): S =>
  durations.reduce(
    (lapsing, { name, rounds }) =>
      effectRoundsLeft(lapsing, name, rounds) === 0 ? effectEnded(lapsing, name) : lapsing,
    state,
  );

/** The state with no effect holding an encounter round, which the encounter's end makes meaningless. */
export const effectRoundsForgotten = <S extends Effects>(state: S): S => ({
  ...state,
  activeEffects: state.activeEffects.map(({ round: _round, ...effect }) => effect),
});

/** The state with the effect dropped, as a rest or a fresh start does, and nothing it left behind applied. */
export const effectRemoved = <S extends Effects>(state: S, name: string): S => ({
  ...state,
  activeEffects: state.activeEffects.filter((effect) => effect.name !== name),
});

/**
 * The state with the effect ended and nothing it spent restored, and with what its spell leaves
 * behind when it ends, such as Haste's lethargy, held as the conditions the player clears.
 */
export function effectEnded<S extends Effects>(state: S, name: string): S {
  const running = state.activeEffects.find((effect) => effect.name === name);
  const ended = effectRemoved(state, name);
  const { spell, item } = running ?? {};
  const after =
    (spell && "source" in spell && ongoingEffectOf(spell, name)?.after) ||
    (item && itemActivation(item)?.after);
  if (!after || !ended.conditions || !ended.customConditions) return ended;
  const { conditions, customConditions } = ended;
  return {
    ...ended,
    conditions: [
      ...conditions,
      ...(after.conditions ?? []).filter(
        (held) => !conditions.some(({ name: heldName }) => heldName === held.name),
      ),
    ],
    customConditions: [
      ...customConditions,
      ...(after.custom ?? []).filter(
        (held) => !customConditions.some((each) => each.toLowerCase() === held.toLowerCase()),
      ),
    ],
  };
}

/** The state with each running effect of `startable` that `cause` ends early ended. */
export const effectsEndedBy = <S extends Effects>(
  state: S,
  startable: readonly { name: string; endsOn: readonly EffectEnd[] }[],
  cause: EffectEnd,
): S =>
  startable.reduce(
    (ending, { name, endsOn }) => (endsOn.includes(cause) ? effectEnded(ending, name) : ending),
    state,
  );

const WORN: Partial<Record<EffectEnd, string>> = {
  medium: "Medium armor is worn.",
  heavy: "Heavy armor is worn.",
  shield: "A shield is equipped.",
};

/** Why an effect that `endsOn` ends cannot start in the armor categories `worn`, or null where it can. */
export function effectBlockedBy(
  endsOn: readonly EffectEnd[],
  worn: readonly (string | undefined)[],
): string | null {
  const blocking = endsOn.find((end) => worn.includes(end));
  return blocking ? (WORN[blocking] ?? null) : null;
}

/** The state with each effect the spell `spell` started dropped, as a fresh cast of it does, and nothing left behind applied. */
export const spellEffectsDropped = <S extends Effects>(state: S, spell: EntryRef): S => ({
  ...state,
  activeEffects: state.activeEffects.filter(
    (effect) => !effect.spell || entryKey(effect.spell) !== entryKey(spell),
  ),
});

/** The state with each effect the spell `spell` started ended, as its concentration ending ends them. */
export const spellEffectsEnded = <S extends Effects>(state: S, spell: EntryRef): S =>
  state.activeEffects
    .filter((effect) => effect.spell && entryKey(effect.spell) === entryKey(spell))
    .reduce((ending, { name }) => effectEnded(ending, name), state);
