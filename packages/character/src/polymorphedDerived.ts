import {
  ABILITIES,
  ABILITY_LABEL,
  abilityModifier,
  abilityModifierBreakdown,
  breakdown,
  passiveScore,
  type Term,
} from "@dnd/rules";
import type { CharacterDerived } from "./characterDerived.ts";
import type { CharacterDefinition } from "./definition.ts";
import type { TermReference } from "./derivedField.ts";
import { exhaustionPenaltyTerms } from "./exhaustionPenalty.ts";
import type { Ability } from "./refs.ts";
import { exhaustionRuleset } from "./resolve.ts";
import type { CharacterState } from "./state.ts";
import { modifierTerms, onKind, onSave, onSkill } from "./temporaryModifiers.ts";

/** A form's statistics as its stat block prints them: six scores, and the saves and skills it lists, skills by lowercased name. */
type FormStatistics = {
  scores: Record<Ability, number>;
  saves: Partial<Record<Ability, number>>;
  skills: Readonly<Record<string, number>>;
};

const computed = (terms: Term<TermReference>[]) => {
  const { total } = breakdown(terms);
  return { computed: total, manual: null, terms };
};

const perAbility = <T>(field: (ability: Ability) => T) =>
  Object.fromEntries(ABILITIES.map((ability) => [ability, field(ability)])) as Record<Ability, T>;

/**
 * `derived` with the ability scores, checks, saves and skills of `form`, whose statistics a
 * spell such as Polymorph put in place of the character's own, mental scores included. A save
 * or skill the stat block lists reads that bonus, and any other the form's ability modifier.
 * What another creature put on the character still counts: exhaustion and the temporary
 * modifiers state holds. What the character's own features, feats and gear give does not, so
 * their roll effects and options go, and the override each value carries waits, unread, for
 * the form to end. Everything else in `derived` stays the character's.
 */
export function polymorphedDerived(
  derived: CharacterDerived,
  form: { name: string } & FormStatistics,
  state: Pick<CharacterState, "exhaustion" | "temporaryModifiers">,
  definition: Pick<CharacterDefinition, "edition" | "houseRules">,
): CharacterDerived {
  const exhaustion = exhaustionPenaltyTerms(state.exhaustion, exhaustionRuleset(definition));
  const modifier = (ability: Ability) => abilityModifier(form.scores[ability]);
  const listed = (value: number | undefined, otherwise: Term<TermReference>[]) =>
    value === undefined ? otherwise : [{ label: `${form.name}'s stat block`, value }];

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
    rollEffects: { computed: [], manual: null, terms: [] },
    rollOptions: { computed: [], manual: null, terms: [] },
  };
}
