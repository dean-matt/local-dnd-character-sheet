import {
  classProficiencyGrantsSchema,
  multiclassEntrySchema,
  proficiencyGrantsSchema,
  type SearchHit,
} from "@dnd/catalog";
import type { CharacterDefinition } from "@dnd/character";
import { type Granted, resolveGrants } from "./proficiencyGrants.ts";

/**
 * What a race or subrace and a background grant outright, with the starting class's
 * proficiencies and each other class's multiclass gains, resolved against `hits` in
 * `edition`. Each argument is a row's `json`; a source left `undefined` grants nothing.
 */
export function rowGrants(
  sources: readonly unknown[],
  starting: readonly unknown[],
  entered: readonly unknown[],
  hits: readonly SearchHit[],
  edition: CharacterDefinition["edition"],
): Granted {
  return resolveGrants(
    [
      ...sources.flatMap((json) => (json ? [proficiencyGrantsSchema.parse(json)] : [])),
      ...starting.map((json) => classProficiencyGrantsSchema.parse(json)),
      ...entered.map((json) =>
        classProficiencyGrantsSchema.parse(multiclassEntrySchema.parse(json)),
      ),
    ],
    hits,
    edition,
  );
}
