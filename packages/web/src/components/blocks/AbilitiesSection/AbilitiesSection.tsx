/**
 * The numbers a player reads constantly. Every computed number comes off the derived
 * block; the definition supplies only what a player chose — the scores, which saves and
 * skills they are proficient in, and the skills they hold — the derived block what feats
 * grant beside them, and `Vitals` reads what play has spent from state. A number opens its
 * terms and override in a popover; an ability, a save or a skill opens its terms and the
 * catalog's rules text in a modal. While Polymorphed or Wild Shaped, the numbers the form
 * supplies, by `formShown`, replace the character's, whose overrides wait unedited; each carries
 * the paw that marks it the form's and names the character's own in its breakdown, and a save
 * or skill whose bonus Wild Shape compared names both. A companion a feature grants follows the
 * character's own numbers.
 */
import {
  ABILITIES,
  ABILITY_LABEL,
  type CharacterDerived,
  type CharacterRecord,
  derivedValue,
  effectsOnRoll,
  refKey,
} from "@dnd/character";
import { type ReactNode, useRef, useState } from "react";
import { EmptyState } from "../../../EmptyState.tsx";
import { useConditionEffects } from "../../../hooks/useConditionEffects.ts";
import { useHeldForm } from "../../../hooks/useHeldForm.ts";
import { formShown } from "../../../lib/formShown.ts";
import { Card } from "../../Card.tsx";
import { SaveOverride } from "../../overrideContext.ts";
import type { FormSource } from "../formSource.ts";
import { AbilityScores } from "./AbilityScores.tsx";
import { AddHomebrewSkill } from "./AddHomebrewSkill.tsx";
import { editionRules, SAVE_RULES } from "./abilityRules.ts";
import { CatalogSkills } from "./CatalogSkills.tsx";
import { CombatStats } from "./CombatStats.tsx";
import { Companions } from "./Companions/Companions.tsx";
import { Defenses } from "./Defenses/Defenses.tsx";
import { FeatGrants } from "./FeatGrants.tsx";
import { ItemGrants } from "./ItemGrants.tsx";
import { PassiveScores } from "./PassiveScores/PassiveScores.tsx";
import { ProficiencyLegend } from "./ProficiencyLegend.tsx";
import { ProficiencyRow } from "./ProficiencyRow.tsx";
import { Senses } from "./Senses.tsx";
import { Vitals } from "./Vitals/Vitals.tsx";

export function AbilitiesSection({
  character,
  derived,
}: {
  character: CharacterRecord | undefined;
  derived: CharacterDerived | undefined;
}) {
  const addButton = useRef<HTMLButtonElement>(null);
  const [announcement, setAnnouncement] = useState("");
  const ruled = character?.definition ?? { edition: "classic" as const, houseRules: {} };
  const saveConditions = useConditionEffects(character?.id ?? "", ruled, "save");
  const checkConditions = useConditionEffects(character?.id ?? "", ruled, "check");
  const held = useHeldForm(character?.id ?? "", character?.definition);
  if (!character || !derived) return <EmptyState>Abilities isn't available yet.</EmptyState>;
  const { definition } = character;

  const form = held?.form;
  const polymorph = held?.kind === "polymorph" ? held.form : undefined;
  const { shown, compared } = formShown(derived, held, definition);
  // A Polymorph form's numbers are none of the character's, so no override of them saves.
  const asForm = (card: ReactNode) =>
    polymorph ? <SaveOverride.Provider value={null}>{card}</SaveOverride.Provider> : card;
  /** The form's part in a value: supplying it, where it differs from the own, or comparing it. */
  const source = (
    value: CharacterDerived["initiative"],
    own: CharacterDerived["initiative"] | undefined,
    key: string,
  ): FormSource | undefined => {
    const both = compared.get(key);
    if (!form || (value === own && !both)) return undefined;
    return {
      form: form.name,
      ...(own && value !== own && { own }),
      ...(both && { compared: both }),
    };
  };

  const saveProficient = polymorph
    ? new Set(Object.keys(polymorph.saves))
    : new Set<string>([
        ...definition.proficiencies.savingThrows,
        ...derivedValue(derived.featGrants).savingThrows.map(({ name }) => name),
      ]);
  const rollEffects = derivedValue(shown.rollEffects);
  const rollOptions = derivedValue(shown.rollOptions);

  return (
    <div className="flex flex-col gap-3">
      {asForm(
        <AbilityScores
          character={character}
          derived={shown}
          form={form?.name}
          own={form && derived}
        />,
      )}
      {asForm(
        <CombatStats
          characterId={character.id}
          definition={definition}
          derived={shown}
          form={form && { name: form.name, own: derived }}
        />,
      )}
      <Vitals character={character} derived={derived} />
      <Defenses character={character} derived={derived} />
      <Senses derived={derived} />
      <ItemGrants derived={derived} />
      <FeatGrants derived={derived} />
      {asForm(
        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <Card title="Saving Throws">
            <ul className="flex flex-col gap-0.5">
              {ABILITIES.map((ability) => (
                <ProficiencyRow
                  key={ability}
                  level={saveProficient.has(ability) ? "proficient" : "none"}
                  name={ABILITY_LABEL[ability]}
                  label={ability.toUpperCase()}
                  modifier={shown.savingThrows[ability]}
                  overrideKey={`savingThrows.${ability}`}
                  title={`${ABILITY_LABEL[ability]} saving throw`}
                  rules={editionRules(definition, SAVE_RULES)}
                  effects={effectsOnRoll([...rollEffects, ...saveConditions], {
                    roll: "save",
                    ability,
                  })}
                  options={effectsOnRoll(rollOptions, { roll: "save", ability })}
                  from={source(
                    shown.savingThrows[ability],
                    derived.savingThrows[ability],
                    `savingThrows.${ability}`,
                  )}
                />
              ))}
              {shown.concentrationSave && (
                <ProficiencyRow
                  level={saveProficient.has("con") ? "proficient" : "none"}
                  name="Concentration"
                  modifier={shown.concentrationSave}
                  overrideKey="concentrationSave"
                  from={source(
                    shown.concentrationSave,
                    derived.concentrationSave ?? undefined,
                    "concentrationSave",
                  )}
                  title="Concentration saving throw"
                  rules={undefined}
                  effects={effectsOnRoll([...rollEffects, ...saveConditions], {
                    roll: "save",
                    ability: "con",
                  })}
                  options={effectsOnRoll(rollOptions, { roll: "save", ability: "con" })}
                />
              )}
            </ul>
          </Card>
          <Card
            title="Skills"
            action={
              <AddHomebrewSkill
                character={character}
                buttonRef={addButton}
                onAdded={(name) => setAnnouncement(`Added ${name}.`)}
              />
            }
          >
            <CatalogSkills
              character={character}
              derived={shown}
              form={polymorph}
              source={(skill) =>
                source(
                  skill.modifier,
                  derived.skills.find((each) => refKey(each.ref) === refKey(skill.ref))?.modifier,
                  `skills.${refKey(skill.ref)}`,
                )
              }
              checkEffects={checkConditions}
              onRemoved={(name) => {
                setAnnouncement(`Removed ${name}.`);
                addButton.current?.focus();
              }}
            />
            <p role="status" className="sr-only">
              {announcement}
            </p>
            <PassiveScores character={character} derived={shown} />
          </Card>
        </div>,
      )}
      <ProficiencyLegend form={form?.name} />
      <Companions character={character} derived={derived} />
    </div>
  );
}
