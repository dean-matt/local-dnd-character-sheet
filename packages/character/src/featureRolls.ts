/**
 * What held features do to saving throws, checks, initiative and death saves, read from their
 * recorded `roll` mechanics: advantage as roll effects, a bonus that always holds as a term on
 * the roll, and a bonus that holds only `against` something as an option the roll offers.
 */
import { proficiencyBonusBreakdown, type Term } from "@dnd/rules";
import type { RollEffectEntry, RollOption } from "./characterDerived.ts";
import type { TermReference } from "./derivedField.ts";
import { pickedNamesOf } from "./featGrants.ts";
import { type Mechanic, mechanicsOfKind } from "./featureMechanics.ts";
import { type Held, type HoldsFeatures, heldFeatures } from "./heldFeatures.ts";
import type { Ability } from "./refs.ts";
import { totalLevel } from "./summaries.ts";

type RollMechanic = Extract<Mechanic, { kind: "roll" }>;

/** A bonus that always holds: on the saves of `target` or every save, on the checks of the ability `target`, or on the skill `target` names. */
export type FeatureRollBonus = {
  roll: "save" | "check" | "skill";
  target?: string;
  term: Term<TermReference>;
};

/** Each roll a mechanic marks: one per ability or skill it names, or one for every such roll. */
function targetsOf({ roll, abilities, skills }: RollMechanic) {
  if (roll === "check" && skills)
    return skills.map((target) => ({ roll: "skill" as const, target }));
  return (abilities ?? [undefined]).map((target) => ({ roll, ...(target && { target }) }));
}

type FeatureRolls = {
  effects: RollEffectEntry[];
  bonuses: FeatureRollBonus[];
  options: RollOption[];
};

/** The names the player picked into `field` across the features held, in the order the features are held. */
function pickedNames(definition: HoldsFeatures, field: "enemy" | "terrain"): string[] {
  return heldFeatures(definition).flatMap(({ entry }) => pickedNamesOf(definition, entry, field));
}

const bonusValue = (
  bonus: NonNullable<RollMechanic["bonus"]>,
  levels: number,
  proficiency: number,
  modifier: (ability: Ability) => number,
) => {
  if (bonus === "level") return levels;
  if (bonus === "proficiency") return proficiency;
  return typeof bonus === "number" ? bonus : Math.max(1, modifier(bonus));
};

/** Adds the die a mechanic gives, as an option on each skill it names, on every check where it names none, on the saves it names, or on initiative. */
function addDice(into: FeatureRolls, source: string, dice: string, mechanic: RollMechanic) {
  const { against: condition } = mechanic;
  if (condition === undefined) return;
  const roll =
    mechanic.roll === "save" || mechanic.roll === "initiative"
      ? mechanic.roll
      : mechanic.skills
        ? "skill"
        : "check";
  for (const { target } of targetsOf(mechanic))
    into.options.push({ source, dice, roll, ...(target && { target }), condition });
}

/** Adds what one mechanic of the held feature `held` gives to `into`. */
function addMechanic(
  into: FeatureRolls,
  { ref, levels }: Held,
  mechanic: RollMechanic,
  modifier: (ability: Ability) => number,
  proficiency: number,
) {
  const condition = mechanic.against && { condition: mechanic.against };
  const { bonus } = mechanic;
  if (mechanic.dice !== undefined) return addDice(into, ref.name, mechanic.dice, mechanic);
  for (const { roll, target } of targetsOf(mechanic)) {
    const on = { roll, ...(target && { target }) };
    if (bonus === undefined) {
      into.effects.push({ source: ref.name, mode: "advantage", ...on, ...condition });
    } else if (roll === "save" || roll === "check" || roll === "skill") {
      const value = bonusValue(bonus, levels, proficiency, modifier);
      const at = { roll, ...(target && { target }) };
      if (condition) into.options.push({ source: ref.name, value, ...at, ...condition });
      else into.bonuses.push({ ...at, term: { label: ref.name, value, reference: ref } });
    }
  }
}

export function featureRolls(
  definition: HoldsFeatures,
  modifier: (ability: Ability) => number,
  raging: boolean,
): FeatureRolls {
  const rolls: FeatureRolls = { effects: [], bonuses: [], options: [] };
  const proficiency = proficiencyBonusBreakdown(totalLevel(definition)).total;
  const picked = {
    enemy: pickedNames(definition, "enemy"),
    terrain: pickedNames(definition, "terrain"),
  };
  for (const held of heldFeatures(definition))
    for (const { of, ...mechanic } of mechanicsOfKind(held.entry, "roll")) {
      if (mechanic.while === "raging" && !raging) continue;
      const names = of ? picked[of] : [];
      const against =
        names.length > 0 ? `${mechanic.against}: ${names.join(", ")}` : mechanic.against;
      addMechanic(rolls, held, { ...mechanic, ...(against && { against }) }, modifier, proficiency);
    }
  return rolls;
}

/** The terms of the bonuses that always hold on one save, one ability check or one skill, a skill taking its ability's check bonuses. */
export function rollBonusTerms(
  bonuses: readonly FeatureRollBonus[],
  on:
    | { roll: "save" | "check"; ability: Ability }
    | { roll: "skill"; skill: string; ability: Ability | null },
): Term<TermReference>[] {
  const holds = ({ roll, target }: FeatureRollBonus) => {
    if (on.roll === "save")
      return roll === "save" && (target === undefined || target === on.ability);
    if (roll === "check") return target === on.ability;
    return (
      on.roll === "skill" && roll === "skill" && target?.toLowerCase() === on.skill.toLowerCase()
    );
  };
  return bonuses.filter(holds).map(({ term }) => term);
}
