import {
  ABILITIES,
  ABILITY_LABEL,
  abilityModifier,
  abilityModifierBreakdown,
  breakdown,
  type Term,
} from "@dnd/rules";
import type { CharacterDerived } from "./characterDerived.ts";
import type { TermReference } from "./derivedField.ts";
import { refKey } from "./keys.ts";
import { computed, type FormStatistics, formArmorClass, formSpeed } from "./polymorphedDerived.ts";
import type { Ability } from "./refs.ts";
import { derivedValue } from "./resolve.ts";
import type { CharacterState } from "./state.ts";

type Field = CharacterDerived["savingThrows"][Ability];

const PHYSICAL: readonly Ability[] = ["str", "dex", "con"];
const PROFICIENCY = "Proficiency";

/** A save or skill both the druid and the beast are proficient in: each one's bonus. */
export type FormComparison = { own: number; form: number };

/**
 * `derived` under a 2014 Wild Shape into `form`: the beast's Strength, Dexterity and
 * Constitution, armor class and speed, and the druid's own mental scores, proficiency bonus,
 * features and proficiencies, and gains the beast's. Each save and skill keeps the druid's terms
 * with the beast's physical modifiers in place; where the stat block lists it, the druid is
 * proficient, and the stat block's bonus replaces the ability and proficiency terms where higher.
 * `compared` holds both bonuses for each save or skill the stat block lists, keyed `savingThrows.<ability>`
 * or `skills.<ref key>`. A field the beast does not change is returned as the same object, its
 * override intact.
 *
 * A term is found by the label `derive` gives it, the ability's name or `Proficiency`; a
 * feature that adds a term scaled by a physical score keeps the druid's value. Reading the
 * scores into `derive` itself is the way out.
 */
export function wildShapedDerived(
  derived: CharacterDerived,
  form: { name: string } & FormStatistics,
  state: Pick<CharacterState, "temporaryModifiers" | "conditions">,
): { derived: CharacterDerived; compared: Map<string, FormComparison> } {
  const compared = new Map<string, FormComparison>();
  const physical = (ability: Ability | null): ability is Ability =>
    ability !== null && PHYSICAL.includes(ability);
  const modifier = (ability: Ability) => abilityModifier(form.scores[ability]);
  const bonus = derivedValue(derived.proficiencyBonus);

  const same = (field: Field, terms: Term<TermReference>[]) =>
    terms.length === field.terms.length &&
    terms.every((term, index) => term === field.terms[index]);

  /** `terms` with the druid's full proficiency bonus, raising a lesser one or adding it. */
  const proficient = (terms: Term<TermReference>[]): Term<TermReference>[] => {
    const held = terms.find((term) => term.label === PROFICIENCY);
    if (!held) return [...terms, { label: PROFICIENCY, value: bonus }];
    return terms.map((term) =>
      term === held && term.value < bonus ? { ...term, value: bonus } : term,
    );
  };

  /**
   * `field` with the beast's modifier for `ability`. A save or skill the stat block lists is one
   * the druid gains proficiency in, at the druid's own bonus, and the stat block's bonus replaces
   * the modifier and proficiency where it is higher.
   */
  function shaped(
    field: Field,
    ability: Ability | null,
    listed: number | undefined,
    key: string,
  ): Field {
    const label = ability && ABILITY_LABEL[ability];
    const renamed = `${form.name}'s ${label}`;
    let terms: Term<TermReference>[] = field.terms.map((term) =>
      physical(ability) && term.label === label
        ? { ...term, label: renamed, value: modifier(ability) }
        : term,
    );
    if (listed !== undefined) {
      terms = proficient(terms);
      const core = terms.filter(
        (term) => term.label === PROFICIENCY || term.label === label || term.label === renamed,
      );
      const rest = breakdown(terms.filter((term) => !core.includes(term))).total;
      // The druid's override stands for its whole bonus, so its core is what remains of it.
      const own =
        same(field, terms) && field.manual !== null ? field.manual - rest : breakdown(core).total;
      compared.set(key, { own, form: listed });
      if (listed > own) {
        terms = [
          { label: `${form.name}'s stat block`, value: listed },
          ...terms.filter((term) => !core.includes(term)),
        ];
      }
    }
    return same(field, terms) ? field : computed(terms);
  }

  const perAbility = <T>(field: (ability: Ability) => T) =>
    Object.fromEntries(ABILITIES.map((ability) => [ability, field(ability)])) as Record<Ability, T>;
  const perPhysical = <T>(own: Record<Ability, T>, field: (ability: Ability) => T) =>
    perAbility((ability) => (physical(ability) ? field(ability) : own[ability]));

  const savingThrows = perAbility((ability) =>
    shaped(derived.savingThrows[ability], ability, form.saves[ability], `savingThrows.${ability}`),
  );
  const concentrationSave =
    derived.concentrationSave && savingThrows.con !== derived.savingThrows.con
      ? computed([
          ...savingThrows.con.terms,
          ...derived.concentrationSave.terms.slice(derived.savingThrows.con.terms.length),
        ])
      : derived.concentrationSave;

  const skills = derived.skills.map((skill) => {
    const modifier = shaped(
      skill.modifier,
      skill.ability,
      form.skills[skill.ref.name.toLowerCase()],
      `skills.${refKey(skill.ref)}`,
    );
    if (modifier === skill.modifier) return skill;
    const shift = modifier.computed - skill.modifier.computed;
    return {
      ...skill,
      modifier,
      passive: { computed: skill.passive.computed + shift, manual: null, terms: [] },
    };
  });

  // The initiative's first term is the Dexterity modifier `abilityModifierBreakdown` gives.
  const [, ...initiativeRest] = derived.initiative.terms;
  const dexterity = abilityModifierBreakdown<TermReference>(form.scores.dex).terms;

  return {
    derived: {
      ...derived,
      abilityScores: perPhysical(derived.abilityScores, (ability) =>
        computed([{ label: form.name, value: form.scores[ability] }]),
      ),
      abilityModifiers: perPhysical(derived.abilityModifiers, (ability) =>
        computed(abilityModifierBreakdown<TermReference>(form.scores[ability]).terms),
      ),
      abilityChecks: perPhysical(derived.abilityChecks, (ability) =>
        computed(
          derived.abilityChecks[ability].terms.map((term) =>
            term.label === "Ability modifier" ? { ...term, value: modifier(ability) } : term,
          ),
        ),
      ),
      savingThrows,
      concentrationSave,
      skills,
      armorClass: formArmorClass(form, state),
      speed: formSpeed(form, state),
      initiative: computed([...dexterity, ...initiativeRest]),
    },
    compared,
  };
}
