import {
  adjustedDamage,
  type DamageDefense,
  deathSave,
  formDamage,
  type HitDie,
  heal,
  hitDieHealing,
  REQUIRED_DEATH_SAVES,
  takeDamage,
} from "@dnd/rules";
import type { CharacterDerived } from "./characterDerived.ts";
import { concentrationLapsed } from "./concentration.ts";
import type { CharacterDefinition } from "./definition.ts";
import type { HitDieCondition } from "./featureMechanics.ts";
import { effectsEndedBy } from "./ongoingEffects.ts";
import { rageEnded } from "./rage.ts";
import { derivedValue, houseRule } from "./resolve.ts";
import { sheetState } from "./rest.ts";
import type { CharacterState } from "./state.ts";

type Sheet = Pick<CharacterDerived, "hitPointMaximum">;

type HitDiceSheet = Sheet &
  Pick<
    CharacterDerived,
    | "hitDice"
    | "spellSlots"
    | "pactSlots"
    | "classResources"
    | "abilityModifiers"
    | "hitDieFloor"
    | "hitDieConditions"
  >;

/** What a hit die spend states about itself, which the held features' conditions apply to. */
export type HitDieSpendTerms = { conditions?: readonly HitDieCondition[]; extra?: number };

const stated = (
  derived: Pick<CharacterDerived, "hitDieConditions">,
  conditions: readonly HitDieCondition[] = [],
) => derived.hitDieConditions.filter(({ when }) => conditions.includes(when));

/**
 * The notation a hit die spend of `die` rolls: the die, the extra dice of each held feature
 * whose condition the spend states, and the Constitution modifier with their bonuses.
 */
export function hitDieSpendNotation(
  derived: Pick<CharacterDerived, "hitDieConditions" | "abilityModifiers">,
  die: HitDie,
  conditions: readonly HitDieCondition[] = [],
): string {
  const active = stated(derived, conditions);
  const modifier =
    derivedValue(derived.abilityModifiers.con) + active.reduce((sum, { bonus }) => sum + bonus, 0);
  const dice = active.flatMap(({ dice }) => (dice ? [`+${dice}`] : []));
  return `1d${die}${dice.join("")}${modifier === 0 ? "" : `${modifier < 0 ? "-" : "+"}${Math.abs(modifier)}`}`;
}

const NO_SAVES = { successes: 0, failures: 0 };

type Changed = { state: CharacterState; outcome: ReturnType<typeof heal>["outcome"] };

function changed(state: CharacterState, result: ReturnType<typeof heal>): Changed {
  return {
    state: { ...state, hitPoints: result.hitPoints, deathSaves: result.deathSaves },
    outcome: result.outcome,
  };
}

/**
 * The defenses the sheet shows against damage of `type`: those the derived block grants, a
 * rage's among them while one is active, and those the player added by hand. A defense named
 * `nonmagical` or `nonmagical <type>` holds only against damage that is not `magical`.
 */
function defensesAgainst(
  definition: Pick<CharacterDefinition, "addedDefenses">,
  derived: Pick<CharacterDerived, "defenses">,
  type: string,
  magical: boolean,
): DamageDefense[] {
  const granted = derivedValue(derived.defenses);
  const { addedDefenses: added } = definition;
  const names = magical ? [type] : [type, `nonmagical ${type}`, "nonmagical"];
  const holds = (grants: readonly { name: string }[], typed: readonly string[] = []) =>
    grants.some(({ name }) => names.includes(name)) || typed.some((name) => names.includes(name));
  return [
    ...(holds(granted.damageImmunities, added.damageImmunities) ? (["immunity"] as const) : []),
    ...(holds(granted.resistances, added.resistances) ? (["resistance"] as const) : []),
    ...(holds(granted.vulnerabilities) ? (["vulnerability"] as const) : []),
  ];
}

/** Whether the sheet holds, granted or added by hand, a resistance or immunity that only nonmagical damage meets. */
export const holdsNonmagicalDefense = (
  definition: Pick<CharacterDefinition, "addedDefenses">,
  derived: Pick<CharacterDerived, "defenses">,
): boolean => {
  const { resistances, damageImmunities } = derivedValue(derived.defenses);
  const { addedDefenses: added } = definition;
  return [
    ...resistances.map(({ name }) => name),
    ...damageImmunities.map(({ name }) => name),
    ...(added.resistances ?? []),
    ...(added.damageImmunities ?? []),
  ].some((name) => name.startsWith("nonmagical"));
};

type Form = NonNullable<CharacterState["polymorph"]>;

const FORMS = ["polymorph", "wildShape"] as const;

/**
 * The form whose own hit points take damage and healing, with the state field that holds it: a
 * Polymorph form before a Wild Shape, since the spell lands on the shape the druid took.
 * Undefined where no form's hit points are counted.
 */
export function countedForm(state: CharacterState) {
  for (const key of FORMS) {
    const form: Form | null = state[key];
    if (form?.hitPoints) return { key, form, hitPoints: form.hitPoints };
  }
  return undefined;
}

const withForm = (state: CharacterState, key: (typeof FORMS)[number], form: Form | null) =>
  key === "polymorph" ? { ...state, polymorph: form } : { ...state, wildShape: form };

/**
 * `state` with `form` taken by Polymorph or True Polymorph, where `hitPoints` are the monster's,
 * or null where it prints no plain number. A classic character takes them as the form's own
 * pool; a 2024 character keeps their own and gains as many temporary hit points, in place of any
 * held.
 */
export function polymorphedState(
  definition: Pick<CharacterDefinition, "edition">,
  state: CharacterState,
  form: Omit<Form, "hitPoints" | "grantedTemporary">,
  hitPoints: number | null,
): CharacterState {
  if (hitPoints === null) return { ...state, polymorph: form };
  if (definition.edition === "one") {
    return {
      ...state,
      polymorph: { ...form, grantedTemporary: true },
      hitPoints: { ...state.hitPoints, temporary: hitPoints },
    };
  }
  return {
    ...state,
    polymorph: { ...form, hitPoints: { current: hitPoints, maximum: hitPoints } },
  };
}

/**
 * `state` with its Polymorph form ended. The temporary hit points a 2024 form granted vanish with
 * it; a classic form's pool goes with the form.
 */
export function polymorphEndedState(state: CharacterState): CharacterState {
  const ended = { ...state, polymorph: null };
  if (!state.polymorph?.grantedTemporary) return ended;
  return { ...ended, hitPoints: { ...state.hitPoints, temporary: 0 } };
}

/**
 * The state after `amount` damage of `type`, by `takeDamage`, against the maximum the sheet
 * shows and under the table's `noInstantDeath`. Typed damage first meets the defenses the sheet
 * shows against it, by `adjustedDamage`, a nonmagical defense meeting it unless `magical`;
 * untyped damage applies as given. Returns the amount
 * taken and the defenses that changed it. Damage at 0 counts one death save failure, or two
 * from a `critical` hit. Damage that leaves the character at 0 ends concentration, by
 * `concentrationLapsed`, any rage, by `rageEnded`, and each effect that incapacitation ends.
 * A form with counted hit points takes the damage first, by `formDamage`; at 0 it ends, and the
 * damage past it falls on the next form, or the character's own hit points as above. A 2024
 * Polymorph ends once the temporary hit points it granted run out; True Polymorph lasts.
 */
export function damagedState(
  definition: Pick<CharacterDefinition, "houseRules" | "addedDefenses">,
  derived: Sheet & Pick<CharacterDerived, "defenses" | "startableFeatures">,
  state: CharacterState,
  amount: number,
  {
    type,
    critical = false,
    magical = false,
  }: { type?: string; critical?: boolean; magical?: boolean } = {},
): Changed & ReturnType<typeof adjustedDamage> {
  const adjusted = adjustedDamage(
    amount,
    type === undefined ? [] : defensesAgainst(definition, derived, type, magical),
  );
  return { ...formsDamage(definition, derived, state, adjusted.amount, critical), ...adjusted };
}

function formsDamage(
  definition: Pick<CharacterDefinition, "houseRules">,
  derived: Sheet & Pick<CharacterDerived, "startableFeatures">,
  state: CharacterState,
  amount: number,
  critical: boolean,
): Changed {
  const counted = countedForm(state);
  if (!counted) return polymorphLapsed(ownDamage(definition, derived, state, amount, critical));
  const { key, form } = counted;
  const struck = formDamage(
    { current: counted.hitPoints.current, temporary: state.hitPoints.temporary },
    amount,
  );
  const hitPoints = { ...state.hitPoints, temporary: struck.hitPoints.temporary };
  if (struck.hitPoints.current > 0) {
    const shaped = {
      ...form,
      hitPoints: { ...counted.hitPoints, current: struck.hitPoints.current },
    };
    return { state: withForm({ ...state, hitPoints }, key, shaped), outcome: "conscious" };
  }
  const reverted = withForm({ ...state, hitPoints }, key, null);
  return formsDamage(definition, derived, reverted, struck.excess, critical);
}

function polymorphLapsed(after: Changed): Changed {
  const form = after.state.polymorph;
  if (!form?.grantedTemporary || form.spell || after.state.hitPoints.temporary > 0) return after;
  return { ...after, state: { ...after.state, polymorph: null } };
}

function ownDamage(
  definition: Pick<CharacterDefinition, "houseRules">,
  derived: Sheet & Pick<CharacterDerived, "startableFeatures">,
  state: CharacterState,
  amount: number,
  critical: boolean,
): Changed {
  const result = takeDamage(
    state.hitPoints,
    state.deathSaves,
    derivedValue(derived.hitPointMaximum),
    amount,
    { instantDeath: !houseRule(definition, "noInstantDeath"), critical },
  );
  const after = changed(state, result);
  const lapsed = concentrationLapsed(after.state);
  return {
    ...after,
    state:
      lapsed.hitPoints.current === 0
        ? effectsEndedBy(rageEnded(lapsed), derived.startableFeatures, "incapacitated")
        : lapsed,
  };
}

/**
 * The state after `amount` healing, by `heal`, against the maximum the sheet shows, or against
 * the maximum of a form with counted hit points, by `countedForm`, which takes the healing instead.
 */
export function healedState(derived: Sheet, state: CharacterState, amount: number): Changed {
  const counted = countedForm(state);
  if (!counted) {
    return changed(
      state,
      heal(state.hitPoints, state.deathSaves, derivedValue(derived.hitPointMaximum), amount),
    );
  }
  const { current, maximum } = counted.hitPoints;
  const healed = heal({ current, temporary: 0 }, NO_SAVES, maximum, amount);
  const hitPoints = { current: healed.hitPoints.current ?? maximum, maximum };
  return {
    state: withForm(state, counted.key, { ...counted.form, hitPoints }),
    outcome: "conscious",
  };
}

/** Whether the character's hit points stand at the maximum the sheet shows. */
export function atHitPointMaximum(derived: Sheet, state: CharacterState): boolean {
  const maximum = derivedValue(derived.hitPointMaximum);
  return (state.hitPoints.current ?? maximum) >= maximum;
}

/**
 * Where a character at 0 hit points stands, read from the stored counts, or undefined above
 * 0. Three successes read as stable because the sheet stores them where `deathSave` clears
 * both counts, so a stable character is told apart from one who just dropped. Death wins
 * where both columns read three.
 */
export function deathSaveStatus(
  derived: Sheet,
  state: CharacterState,
): "dying" | "stable" | "dead" | undefined {
  if ((state.hitPoints.current ?? derivedValue(derived.hitPointMaximum)) > 0) return undefined;
  if (state.deathSaves.failures >= REQUIRED_DEATH_SAVES) return "dead";
  if (state.deathSaves.successes >= REQUIRED_DEATH_SAVES) return "stable";
  return "dying";
}

/**
 * The state after a death save of `roll` on the d20 and `modifier` from a granted die, by `deathSave`. A 20 heals 1 hit point,
 * through `heal`, so a maximum of 1 writes null as any heal to the maximum does. A third
 * success stores three successes for `deathSaveStatus` to read.
 */
export function deathSaveRolledState(
  derived: Sheet,
  state: CharacterState,
  roll: number,
  modifier = 0,
): { state: CharacterState; outcome: ReturnType<typeof deathSave>["outcome"] } {
  const { outcome, ...counts } = deathSave(state.deathSaves, roll, modifier);
  if (outcome === "conscious") return healedState(derived, state, 1);
  const deathSaves =
    outcome === "stable" ? { successes: REQUIRED_DEATH_SAVES, failures: 0 } : counts;
  return { state: { ...state, deathSaves }, outcome };
}

/**
 * The state after spending one `die` hit die on a face of `roll`, or undefined where the
 * character is dead, already at maximum hit points, the sheet's pool for that size has none
 * left, or a form with counted hit points stands. The form takes the monster's Hit Dice, which
 * the sheet does not track, so the character's own pool is not spent on it. The pool
 * loses one die and the hit points gain the roll plus the Constitution modifier the sheet
 * shows, raised to the floor a held feature sets, by `hitDieHealing` and `healedState`, in the one state.
 * The spend's `conditions` add what the held features give under each, and `extra` is the total
 * of the extra dice rolled with them; `added` is that sum with their bonuses.
 */
export function hitDieSpentState(
  definition: Pick<CharacterDefinition, "edition">,
  derived: HitDiceSheet,
  state: CharacterState,
  die: HitDie,
  roll: number,
  { conditions, extra = 0 }: HitDieSpendTerms = {},
): { state: CharacterState; regained: number; modifier: number; added: number } | undefined {
  if (deathSaveStatus(derived, state) === "dead") return undefined;
  if (countedForm(state)) return undefined;
  if (atHitPointMaximum(derived, state)) return undefined;
  const held = sheetState(derived, state);
  const pool = held.hitDice.find((candidate) => candidate.die === die);
  if (!pool || pool.remaining < 1) return undefined;
  const modifier = derivedValue(derived.abilityModifiers.con);
  const active = stated(derived, conditions);
  const added = active.reduce((sum, { bonus }) => sum + bonus, active.length > 0 ? extra : 0);
  const floor = Math.max(derived.hitDieFloor, ...active.map((each) => each.floor));
  const regained = hitDieHealing(roll, modifier, definition.edition, floor, added);
  const spent = {
    ...held,
    hitDice: held.hitDice.map((each) =>
      each.die === die ? { ...each, remaining: each.remaining - 1 } : each,
    ),
  };
  const healed = healedState(derived, spent, regained).state;
  const temporary = Math.max(healed.hitPoints.temporary, ...active.map((each) => each.temporary));
  return {
    state: { ...healed, hitPoints: { ...healed.hitPoints, temporary } },
    regained,
    modifier,
    added,
  };
}
