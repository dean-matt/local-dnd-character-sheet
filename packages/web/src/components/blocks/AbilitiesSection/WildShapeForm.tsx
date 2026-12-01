import { beastFormEntries } from "@dnd/catalog";
import { type CharacterDerived, derivedValue } from "@dnd/character";
import { useCharacterState } from "../../../hooks/useCharacterState.ts";
import { RulesEntries } from "../../RulesEntries/RulesEntries.tsx";
import { FormCard } from "./FormCard.tsx";

/**
 * The beast a Wild Shaped druid is, read from its catalog row: its physical scores beside the
 * druid's mental ones, armor class, hit points, speed, senses, traits and actions. Nothing renders while
 * the druid is in their own shape.
 */
export function WildShapeForm({
  characterId,
  derived,
}: {
  characterId: string;
  derived: CharacterDerived;
}) {
  const form = useCharacterState(characterId).data?.state.wildShape ?? null;
  const score = (ability: "int" | "wis" | "cha") => derivedValue(derived.abilityScores[ability]);
  return (
    <FormCard
      form={form}
      title={(name) => `Wild Shape: ${name}`}
      body={(beast) => (
        <>
          <RulesEntries
            entries={beastFormEntries(beast.json, {
              int: score("int"),
              wis: score("wis"),
              cha: score("cha"),
            })}
          />
          <p className="mt-1.5 text-muted">
            Intelligence, Wisdom and Charisma stay the druid's, as do their proficiencies and
            features.
          </p>
        </>
      )}
    />
  );
}
