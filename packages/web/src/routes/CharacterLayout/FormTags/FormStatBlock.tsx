import { beastFormEntries, monsterEntries } from "@dnd/catalog";
import { type CharacterDerived, derivedValue } from "@dnd/character";
import { MonsterRow } from "../../../components/MonsterRow.tsx";
import { RulesEntries } from "../../../components/RulesEntries/RulesEntries.tsx";
import { ErrorState } from "../../../ErrorState.tsx";
import { useCharacterDerived } from "../../../hooks/useCharacterDerived.ts";
import { useMonsterRow } from "../../../hooks/useMonsterRow.ts";
import { LoadingState } from "../../../LoadingState.tsx";
import type { Held } from "./heldForms.ts";

/** The stat block of a `held` form: a Wild Shape beast's with the druid's own mental scores. */
export function FormStatBlock({ characterId, held }: { characterId: string; held: Held }) {
  const monster = useMonsterRow(held.form);
  const derived = useCharacterDerived(characterId);
  if (held.kind === "wildShape" && !derived.data) {
    return derived.isError ? (
      <ErrorState error={derived.error} />
    ) : (
      <LoadingState label={`Loading ${held.form.name}…`} />
    );
  }
  return (
    <MonsterRow
      name={held.form.name}
      monster={monster}
      body={(row) =>
        held.kind === "wildShape" && derived.data ? (
          <>
            <RulesEntries entries={beastFormEntries(row.json, mentalScores(derived.data))} />
            <p className="text-muted">
              Intelligence, Wisdom and Charisma stay the druid's, as do their proficiencies and
              features.
            </p>
          </>
        ) : (
          <RulesEntries entries={monsterEntries(row.json, row.edition)} />
        )
      }
    />
  );
}

const mentalScores = (derived: CharacterDerived) => ({
  int: derivedValue(derived.abilityScores.int),
  wis: derivedValue(derived.abilityScores.wis),
  cha: derivedValue(derived.abilityScores.cha),
});
