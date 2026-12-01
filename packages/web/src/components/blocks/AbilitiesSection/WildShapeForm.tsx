import { beastFormEntries, catalogRowRecordSchema } from "@dnd/catalog";
import { type CharacterDerived, derivedValue } from "@dnd/character";
import { skipToken, useQuery } from "@tanstack/react-query";
import { ErrorState } from "../../../ErrorState.tsx";
import { useCharacterState } from "../../../hooks/useCharacterState.ts";
import { LoadingState } from "../../../LoadingState.tsx";
import { apiGet } from "../../../lib/api.ts";
import { retryUnlessClientError } from "../../../lib/retryUnlessClientError.ts";
import { Card } from "../../Card.tsx";
import { RulesEntries } from "../../RulesEntries/RulesEntries.tsx";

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
  const beast = useQuery({
    queryKey: ["catalog", "monster", form?.name, form?.source],
    queryFn: form
      ? () =>
          apiGet(
            `/catalog/monster/${encodeURIComponent(form.name)}/${encodeURIComponent(form.source)}`,
            catalogRowRecordSchema,
          )
      : skipToken,
    retry: retryUnlessClientError,
  });
  if (!form) return null;
  const score = (ability: "int" | "wis" | "cha") => derivedValue(derived.abilityScores[ability]);
  return (
    <Card title={`Wild Shape: ${form.name}`}>
      {beast.isPending ? (
        <LoadingState label={`Loading ${form.name}…`} />
      ) : beast.isError ? (
        <ErrorState error={beast.error} />
      ) : (
        <>
          <RulesEntries
            entries={beastFormEntries(beast.data.json, {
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
    </Card>
  );
}
