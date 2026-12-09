import {
  ABILITIES,
  ABILITY_LABEL,
  type Ability,
  abilityScore,
  abilityScoreBreakdown,
  abilityScoresSchema,
  type CharacterDerived,
  type CharacterRecord,
  derivedValue,
  effectsOnRoll,
} from "@dnd/character";
import { Info } from "lucide-react";
import { useId } from "react";
import { z } from "zod";
import { useConditionEffects } from "../../../hooks/useConditionEffects.ts";
import { useUpdateCharacterDefinition } from "../../../hooks/useUpdateCharacterDefinition.ts";
import { listed } from "../../../lib/listed.ts";
import { rollTerms } from "../../../lib/rollTerms.ts";
import { Card } from "../../Card.tsx";
import { Field } from "../../Field/Field.tsx";
import { InputField } from "../../InputField.tsx";
import { ModeRoll } from "../../ModeRoll.tsx";
import { Popover } from "../../Popover.tsx";
import { DerivedBreakdown } from "../DerivedBreakdown.tsx";
import { DerivedValue } from "../DerivedValue.tsx";
import { FormMark } from "../FormMark.tsx";
import { RollEffectChip } from "../RollEffectChip.tsx";
import { signed } from "../signed.ts";
import { ABILITY_RULES, editionRules } from "./abilityRules.ts";
import { StatTile } from "./StatTile.tsx";

const ABILITY_LABEL_CLASS = "text-[10px] tracking-[0.06em]";
const SCORE_BOX = "w-12 py-1 text-center text-number";

/**
 * The scores the player may type where increases move the base by `raised`:
 * the base an edit saves stays within the 1 to 30 the definition takes, and the score
 * never drops below 1, though an increase may carry it past 30.
 */
function scoreSchema(raised: number) {
  if (raised === 0) return abilityScoresSchema.valueType;
  const low = Math.max(1, 1 + raised);
  const error = `With ${signed(raised)} from increases, a score is a whole number from ${low} to ${30 + raised}.`;
  return z
    .int({ error })
    .min(low, { error })
    .max(30 + raised, { error });
}

/**
 * Why typing cannot move this score, or null where it can. Any item term locks it, a plain
 * bonus too: the save sets the base from the score without item grants, so a typed score
 * would land off by the bonus.
 */
function lockReason(
  definition: CharacterRecord["definition"],
  field: CharacterDerived["abilityScores"][Ability],
  ability: Ability,
): string | null {
  if (field.manual !== null) return "overridden";
  const own = abilityScoreBreakdown(definition, ability).terms.length;
  if (field.terms.length === own) return null;
  return `set by ${[...new Set(field.terms.slice(own).map((term) => term.label))].join(", ")}`;
}

/** Digits only: `Number` reads "1e1" and "0x1E" as scores the user never typed. */
const parseScore = (raw: string) => (/^\d+$/.test(raw.trim()) ? Number(raw.trim()) : Number.NaN);

export function AbilityScores({
  character,
  derived,
  form,
  own,
}: {
  character: CharacterRecord;
  derived: CharacterDerived;
  /** The name of a form whose scores `derived` may hold in place of the character's, which no edit reaches. */
  form?: string | undefined;
  /** The character's own block while a `form` stands in: a score that differs from it is the form's, and the note offers it. */
  own?: CharacterDerived | undefined;
}) {
  const { definition } = character;
  const update = useUpdateCharacterDefinition(character.id);
  const reasonId = useId();
  const checkExhaustion = useConditionEffects(character.id, definition, "check");
  // A score the form supplies is a different object from the character's own.
  const formed =
    form && own
      ? ABILITIES.filter((ability) => derived.abilityScores[ability] !== own.abilityScores[ability])
      : [];
  const sourceOf = (ability: Ability) =>
    form && own && formed.includes(ability)
      ? { form, own: own.abilityModifiers[ability] }
      : undefined;
  // A form's score is none of the character's, so no override of it saves.
  const scoreKey = (ability: Ability) =>
    sourceOf(ability) ? undefined : `abilityScores.${ability}`;
  const lockOf = (ability: Ability) =>
    sourceOf(ability)
      ? `set by ${form}`
      : lockReason(definition, derived.abilityScores[ability], ability);
  return (
    <Card title="Ability Scores">
      {form && own && formed.length > 0 && (
        <p className="mb-2 flex flex-wrap items-center gap-1 text-muted text-row">
          {formed.length === ABILITIES.length
            ? `These are ${form}'s scores until the form ends.`
            : `${listed(formed.map((ability) => ABILITY_LABEL[ability]))} are ${form}'s until the form ends.`}
          <Popover
            trigger={
              <span className="text-accent-text underline">{character.name}'s own scores</span>
            }
            triggerLabel={`${character.name}'s own scores`}
            label={`${character.name}'s own scores`}
          >
            <dl className="grid grid-cols-3 gap-x-3 gap-y-0.5 text-row">
              {ABILITIES.map((ability) => (
                <div key={ability} className="flex justify-between gap-2">
                  <dt className="text-muted uppercase">
                    <span aria-hidden="true">{ability}</span>
                    <span className="sr-only">{ABILITY_LABEL[ability]}</span>
                  </dt>
                  <dd className="font-semibold">
                    {derivedValue(own.abilityScores[ability])} (
                    {signed(derivedValue(own.abilityModifiers[ability]))})
                  </dd>
                </div>
              ))}
            </dl>
          </Popover>
        </p>
      )}
      <dl className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {ABILITIES.map((ability) => {
          const { terms } = derived.abilityScores[ability];
          const score = derivedValue(derived.abilityScores[ability]);
          const raised = score - definition.abilityScores[ability];
          const from = sourceOf(ability);
          const supplied = from !== undefined;
          const locked = lockOf(ability);
          const increases = terms
            .slice(1)
            .map((term) => `${signed(term.value)} ${term.label.toLowerCase()}`);
          return (
            <StatTile
              key={ability}
              label={ability}
              name={ABILITY_LABEL[ability]}
              labelClassName={ABILITY_LABEL_CLASS}
              detail={{
                title: ABILITY_LABEL[ability],
                meta:
                  derived.abilityScores[ability].manual !== null || increases.length === 0
                    ? `Score ${score}`
                    : `Score ${score}: base ${definition.abilityScores[ability]}, ${increases.join(", ")}`,
                value: derived.abilityModifiers[ability],
                rules: editionRules(definition, ABILITY_RULES),
                footer: (
                  <div className="flex-1">
                    {/* The meta line already lists the score's terms. */}
                    <DerivedBreakdown
                      name={`${ABILITY_LABEL[ability]} score`}
                      label="Score override"
                      value={{ ...derived.abilityScores[ability], terms: [] }}
                      format={String}
                      overrideKey={scoreKey(ability)}
                    />
                    {derived.abilityScores[ability].manual !== null && (
                      <p className="mt-1 text-muted">
                        The modifier and every roll still read the computed score.
                      </p>
                    )}
                  </div>
                ),
              }}
            >
              {locked === null ? (
                <Field
                  mode="edit"
                  label={`${ABILITY_LABEL[ability]} score`}
                  labelHidden
                  current={score}
                  format={String}
                  parse={parseScore}
                  schema={scoreSchema(raised)}
                  inputClassName={SCORE_BOX}
                  inputMode="numeric"
                  onSave={async (typed: number) => {
                    // The player edits the score they see; the base takes the difference, so
                    // a race's increase stays its own term.
                    await update.mutateAsync((latest) => ({
                      ...latest,
                      abilityScores: {
                        ...latest.abilityScores,
                        [ability]:
                          latest.abilityScores[ability] + typed - abilityScore(latest, ability),
                      },
                    }));
                  }}
                />
              ) : (
                <span className="relative">
                  <InputField
                    label={`${ABILITY_LABEL[ability]} score`}
                    labelHidden
                    type="text"
                    readOnly
                    value={String(score)}
                    describedBy={`${reasonId}-${ability}`}
                    className={`${SCORE_BOX} border-dashed bg-subtle text-muted`}
                  />
                  <span id={`${reasonId}-${ability}`} className="sr-only">
                    {supplied ? locked : `${locked}; change it with Score override in the details`}
                  </span>
                  <span className="-translate-y-1/2 absolute top-1/2 left-full ml-0.5 font-normal text-muted">
                    <Popover
                      trigger={<Info aria-hidden="true" size={14} />}
                      triggerLabel={`Why the ${ABILITY_LABEL[ability]} score is locked`}
                      label={`${ABILITY_LABEL[ability]} score`}
                    >
                      <span className="text-row">{locked}</span>
                    </Popover>
                  </span>
                </span>
              )}
              <span className="flex items-center gap-1">
                <span className="rounded-pill bg-accent px-2 font-semibold text-label text-white [&_.text-accent-text]:text-white">
                  <DerivedValue
                    name={`${ABILITY_LABEL[ability]} modifier`}
                    value={derived.abilityModifiers[ability]}
                    overrideKey={`abilityModifiers.${ability}`}
                    from={
                      supplied && form && own
                        ? { form, own: own.abilityModifiers[ability] }
                        : undefined
                    }
                  />
                </span>
                {from && <FormMark form={from.form} />}
                <RollEffectChip
                  roll={`${ABILITY_LABEL[ability]} check`}
                  effects={[]}
                  check={ABILITY_LABEL[ability]}
                />
              </span>
              <span className="mt-1 font-normal">
                <ModeRoll
                  label={`${ABILITY_LABEL[ability]} check`}
                  type="check"
                  origin={ABILITY_LABEL[ability]}
                  bonus={derivedValue(derived.abilityChecks[ability])}
                  terms={rollTerms(derived.abilityChecks[ability])}
                  effects={[
                    ...effectsOnRoll(derivedValue(derived.rollEffects), { roll: "check", ability }),
                    ...checkExhaustion,
                  ]}
                  options={effectsOnRoll(derivedValue(derived.rollOptions), {
                    roll: "check",
                    ability,
                  })}
                />
              </span>
            </StatTile>
          );
        })}
      </dl>
    </Card>
  );
}
