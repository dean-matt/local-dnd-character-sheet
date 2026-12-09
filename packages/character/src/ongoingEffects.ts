/**
 * A feature's effect the player starts and ends, held by the feature's name in the state's
 * `activeEffects`, and by its uses key too where another feature the character holds shares the name.
 */

import type { CharacterDefinition } from "./definition.ts";
import type { EffectEnd } from "./featureMechanics.ts";
import { itemActivation, itemUsesKey } from "./itemActivations.ts";
import { entryKey } from "./keys.ts";
import type { ContentRef, EntryRef } from "./refs.ts";
import { ongoingEffectOf } from "./spellOngoingEffects.ts";
import type { CharacterState } from "./state.ts";

type Effects = Pick<CharacterState, "activeEffects"> &
  Partial<Pick<CharacterState, "encounter" | "conditions" | "customConditions" | "featureUses">>;

type Running = Effects["activeEffects"][number];

/** An effect by its name, and the key that tells it from a feature's of the same name where one does. */
export type NamedEffect = Pick<Running, "name" | "key">;

/** An effect as a caller names it: by name alone, or as a `NamedEffect`. */
type EffectName = string | NamedEffect;

/**
 * Whether a running entry is the effect `effect` names. An entry without a key matches by name,
 * so a keyed effect also matches one saved before a key told two features of one name apart,
 * and ending either ends it.
 */
function isEffect(effect: EffectName): (running: NamedEffect) => boolean {
  const { name, key } = typeof effect === "string" ? { name: effect, key: undefined } : effect;
  return (running) => (running.key === undefined ? running.name === name : running.key === key);
}

/** The name a rage goes by in the state's `activeEffects`. */
export const RAGE = "Rage";

/**
 * The name Vex's advantage goes by in the state's `activeEffects`, from the marked hit until the
 * next attack roll that takes it.
 */
export const VEX = "Vex";

/** An effect that ends once this many rounds of an encounter have passed since it started. */
export type EffectDuration = NamedEffect & { rounds: number };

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
  startable: readonly { name: string; key?: string; rounds?: number }[],
): EffectDuration[] => [
  { name: RAGE, rounds: edition === "classic" ? 10 : 100 },
  { name: VEX, rounds: 2 },
  ...startable.flatMap(({ name, key, rounds }) =>
    rounds === undefined ? [] : [{ name, ...(key !== undefined && { key }), rounds }],
  ),
];

export const effectRunning = (state: Effects, effect: EffectName) =>
  state.activeEffects.some(isEffect(effect));

/** The names of the effects running in `before` that `after` no longer holds. */
export const effectsGone = (before: Effects, after: Effects): string[] => {
  const id = ({ name, key }: Running) => key ?? name;
  const left = new Set(after.activeEffects.map(id));
  return before.activeEffects.filter((effect) => !left.has(id(effect))).map(({ name }) => name);
};

/**
 * The state with the effect begun, in the encounter round it began in where one runs, and the
 * spell cast on the character that began it where `spell` is given; a running one is unchanged.
 */
export const effectStarted = <S extends Effects>(
  state: S,
  effect: EffectName,
  spell?: EntryRef,
): S => effectBegun(state, effect, spell && { spell });

/** The state with the effect begun by using `item`, as `effectStarted` begins one a spell started; a running one is unchanged. */
export const itemEffectStarted = <S extends Effects>(state: S, name: string, item: ContentRef): S =>
  effectBegun(state, name, { item });

const effectBegun = <S extends Effects>(
  state: S,
  effect: EffectName,
  by: { spell: EntryRef } | { item: ContentRef } | undefined,
): S => {
  if (effectRunning(state, effect)) return state;
  const { name, key } = typeof effect === "string" ? { name: effect, key: undefined } : effect;
  return {
    ...state,
    activeEffects: [
      ...state.activeEffects,
      {
        name,
        ...(key !== undefined && { key }),
        ...by,
        ...(state.encounter && { round: state.encounter.round }),
      },
    ],
  };
};

/** Where a running item effect's rounds are drawn from a budget its activation shares across uses, and how much it holds. */
function roundBudget({ item }: Running): { key: string; count: number } | null {
  const uses = item && itemActivation(item)?.uses;
  return item && uses?.byRound ? { key: itemUsesKey(item), count: uses.count } : null;
}

const budgetSpent = (state: Effects, { key, count }: { key: string; count: number }): number =>
  Math.min(state.featureUses?.find((use) => use.key === key)?.expended ?? 0, count);

/**
 * The rounds the running effect has left of `rounds`, less what earlier uses took from a budget
 * its activation shares, or null where it is not running, began outside an encounter or has no
 * encounter running, which leaves it until the player ends it.
 */
export function effectRoundsLeft(
  state: Effects,
  effect: EffectName,
  rounds: number,
): number | null {
  const running = state.activeEffects.find(isEffect(effect));
  if (running?.round === undefined || !state.encounter) return null;
  const budget = roundBudget(running);
  const allowed = budget ? Math.min(rounds, budget.count - budgetSpent(state, budget)) : rounds;
  return Math.max(0, running.round + allowed - state.encounter.round);
}

/**
 * The state with the rounds a running effect has used since it began added to the budget its
 * activation shares across uses, at least one a use; any other effect, or one begun outside an
 * encounter, leaves it as given.
 */
export function effectTimeCharged<S extends Effects>(state: S, effect: EffectName): S {
  const running = state.activeEffects.find(isEffect(effect));
  const budget = running && roundBudget(running);
  if (!running || !budget || running.round === undefined || !state.encounter || !state.featureUses)
    return state;
  const elapsed = Math.max(1, state.encounter.round - running.round);
  const expended = Math.min(budget.count, budgetSpent(state, budget) + elapsed);
  return {
    ...state,
    featureUses: [
      ...state.featureUses.filter((use) => use.key !== budget.key),
      { key: budget.key, expended },
    ],
  };
}

/** The state with each effect of `durations` that has run its rounds ended. */
export const effectsLapsed = <S extends Effects>(
  state: S,
  durations: readonly EffectDuration[],
): S =>
  durations.reduce(
    (lapsing, duration) =>
      effectRoundsLeft(lapsing, duration, duration.rounds) === 0
        ? effectEnded(lapsing, duration)
        : lapsing,
    state,
  );

/** The state with no effect holding an encounter round, which the encounter's end makes meaningless. */
export const effectRoundsForgotten = <S extends Effects>(state: S): S => {
  const charged = state.activeEffects.reduce(
    (each, effect) => effectTimeCharged(each, effect),
    state,
  );
  return {
    ...charged,
    activeEffects: charged.activeEffects.map(({ round: _round, ...effect }) => effect),
  };
};

/** The state with the effect dropped, as a rest or a fresh start does, and nothing it left behind applied. */
export const effectRemoved = <S extends Effects>(state: S, effect: EffectName): S => {
  const named = isEffect(effect);
  return { ...state, activeEffects: state.activeEffects.filter((running) => !named(running)) };
};

/**
 * The state with the effect ended and nothing it spent restored, and with what its spell leaves
 * behind when it ends, such as Haste's lethargy, held as the conditions the player clears.
 */
export function effectEnded<S extends Effects>(state: S, effect: EffectName): S {
  const running = state.activeEffects.find(isEffect(effect));
  const ended = effectRemoved(effectTimeCharged(state, effect), effect);
  const { name, spell, item } = running ?? {};
  const after =
    (spell && name && "source" in spell && ongoingEffectOf(spell, name)?.after) ||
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
  startable: readonly { name: string; key?: string; endsOn: readonly EffectEnd[] }[],
  cause: EffectEnd,
): S =>
  startable.reduce(
    (ending, effect) => (effect.endsOn.includes(cause) ? effectEnded(ending, effect) : ending),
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
    .reduce((ending, effect) => effectEnded(ending, effect), state);
