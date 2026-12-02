import {
  ABILITIES,
  ABILITY_LABEL,
  type AdvantageMode,
  abilityModifier,
  abilityModifierBreakdown,
  breakdown,
  passiveScore,
  type Term,
} from "@dnd/rules";
import type { CharacterDerived, RollEffectEntry, Speed } from "./characterDerived.ts";
import { speedWithConditions } from "./conditionSpeed.ts";
import type { CharacterDefinition } from "./definition.ts";
import type { TermReference } from "./derivedField.ts";
import { exhaustionPenaltyTerms } from "./exhaustionPenalty.ts";
import type { Ability } from "./refs.ts";
import { exhaustionRuleset } from "./resolve.ts";
import type { CharacterState } from "./state.ts";
import {
  modifierTerms,
  onKind,
  onSave,
  onSkill,
  speedWithModifiers,
} from "./temporaryModifiers.ts";

/**
 * A form's statistics as its stat block prints them: six scores, the saves and skills it
 * lists, skills by lowercased name, and its armor class, proficiency bonus, initiative and speed.
 */
export type FormStatistics = {
  scores: Record<Ability, number>;
  saves: Partial<Record<Ability, number>>;
  skills: Readonly<Record<string, number>>;
  armorClass: number;
  proficiencyBonus: number;
  initiative: { bonus: number; mode?: AdvantageMode };
  speed: Speed;
};

export const computed = (terms: Term<TermReference>[]) => {
  const { total } = breakdown(terms);
  return { computed: total, manual: null, terms };
};

const perAbility = <T>(field: (ability: Ability) => T) =>
  Object.fromEntries(ABILITIES.map((ability) => [ability, field(ability)])) as Record<Ability, T>;

/** A form's speed, with what another creature's modifiers and conditions do to it. */
export function formSpeed(
  form: { name: string; speed: Speed },
  state: Pick<CharacterState, "temporaryModifiers" | "conditions">,
) {
  const modified = speedWithModifiers(form.speed, state);
  const restrained = speedWithConditions(modified.speed, state.conditions);
  return {
    computed: restrained.speed,
    manual: null,
    terms: [
      { label: `${form.name}'s stat block`, value: form.speed.walk },
      ...modified.terms,
      ...restrained.terms,
    ],
  };
}

/** A form's armor class, with the modifiers state holds. */
export function formArmorClass(
  form: { name: string; armorClass: number },
  state: Pick<CharacterState, "temporaryModifiers">,
) {
  return computed([
    { label: `${form.name}'s stat block`, value: form.armorClass },
    ...modifierTerms(state, onKind("armorClass")),
  ]);
}

/**
 * `derived` with the ability scores, checks, saves, skills, armor class, proficiency bonus,
 * initiative and speed of `form`, whose statistics a spell such as Polymorph put in place of
 * the character's own, mental scores included. A save or skill the stat block lists reads that
 * bonus, and any other the form's ability modifier. What another creature put on the character
 * still counts: exhaustion, Restrained and the temporary modifiers state holds. What the
 * character's own features, feats and gear give does not, so their roll effects and options
 * go, the gear melds and weighs nothing, and the override each value carries waits, unread,
 * for the form to end. Everything else in `derived` stays the character's.
 */
export function polymorphedDerived(
  derived: CharacterDerived,
  form: { name: string } & FormStatistics,
  state: Pick<CharacterState, "exhaustion" | "temporaryModifiers" | "conditions">,
  definition: Pick<CharacterDefinition, "edition" | "houseRules">,
): CharacterDerived {
  const exhaustion = exhaustionPenaltyTerms(state.exhaustion, exhaustionRuleset(definition));
  const modifier = (ability: Ability) => abilityModifier(form.scores[ability]);
  const statBlock = (value: number) => ({ label: `${form.name}'s stat block`, value });
  const listed = (value: number | undefined, otherwise: Term<TermReference>[]) =>
    value === undefined ? otherwise : [statBlock(value)];
  const initiativeEffects: RollEffectEntry[] = form.initiative.mode
    ? [{ source: form.name, mode: form.initiative.mode, roll: "initiative" }]
    : [];

  return {
    ...derived,
    abilityScores: perAbility((ability) =>
      computed([{ label: form.name, value: form.scores[ability] }]),
    ),
    abilityModifiers: perAbility((ability) =>
      computed(abilityModifierBreakdown<TermReference>(form.scores[ability]).terms),
    ),
    abilityChecks: perAbility((ability) =>
      computed([{ label: "Ability modifier", value: modifier(ability) }, ...exhaustion]),
    ),
    savingThrows: perAbility((ability) =>
      computed([
        ...listed(form.saves[ability], [
          { label: ABILITY_LABEL[ability], value: modifier(ability) },
        ]),
        ...modifierTerms(state, onSave(ability)),
        ...exhaustion,
      ]),
    ),
    concentrationSave: null,
    skills: derived.skills.map((skill) => {
      const base = [
        ...listed(
          form.skills[skill.ref.name.toLowerCase()],
          skill.ability === null
            ? []
            : [{ label: ABILITY_LABEL[skill.ability], value: modifier(skill.ability) }],
        ),
        ...modifierTerms(state, onKind("check")),
        ...modifierTerms(state, onSkill(skill.ref)),
      ];
      return {
        ...skill,
        modifier: computed([...base, ...exhaustion]),
        passive: { computed: passiveScore(breakdown(base).total, 0), manual: null, terms: [] },
      };
    }),
    speed: formSpeed(form, state),
    proficiencyBonus: computed([statBlock(form.proficiencyBonus)]),
    armorClass: formArmorClass(form, state),
    initiative: computed([
      statBlock(form.initiative.bonus),
      ...modifierTerms(state, onKind("check")),
      ...exhaustion,
    ]),
    carriedWeight: 0,
    rollEffects: { computed: initiativeEffects, manual: null, terms: [] },
    rollOptions: { computed: [], manual: null, terms: [] },
  };
}

/** An attack a stat block prints: its to-hit bonus and the damage rolls a hit deals. */
type FormAttack = {
  name: string;
  bonus: number;
  damage: readonly { dice: string; bonus: number; type: string }[];
};

/**
 * The attacks of `form`, each to-hit bonus with what another creature put on the character:
 * the attack roll modifiers state holds and exhaustion. The character's own features, feats
 * and gear add nothing, nor does an override, which waits for the form to end.
 */
export function formAttacks(
  form: { name: string; attacks: readonly FormAttack[] },
  state: Pick<CharacterState, "exhaustion" | "temporaryModifiers">,
  definition: Pick<CharacterDefinition, "edition" | "houseRules">,
) {
  const added = [
    ...modifierTerms(state, onKind("attackRolls")),
    ...exhaustionPenaltyTerms(state.exhaustion, exhaustionRuleset(definition)),
  ];
  return form.attacks.map(({ name, bonus, damage }) => ({
    name,
    attackBonus: computed([{ label: `${form.name}'s stat block`, value: bonus }, ...added]),
    damage,
  }));
}
