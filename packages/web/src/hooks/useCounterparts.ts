import { type CounterpartQuery, counterpartResponseSchema } from "@dnd/catalog";
import {
  type CharacterDefinition,
  type Counterpart,
  type EditionPick,
  editionPickKey,
} from "@dnd/character";
import { useQuery } from "@tanstack/react-query";
import { apiMutate } from "../lib/api.ts";
import { retryUnlessClientError } from "../lib/retryUnlessClientError.ts";

/**
 * Each pick's row under `edition`, keyed by `editionPickKey`, `null` where that edition
 * prints none. A `POST` that writes nothing, so it is a query.
 */
export function useCounterparts(
  edition: CharacterDefinition["edition"],
  picks: readonly EditionPick[],
) {
  return useQuery({
    queryKey: ["counterparts", edition, picks],
    queryFn: async () => {
      const queries: CounterpartQuery[] = picks.map(({ type, ref, parent }) => ({
        type,
        ...ref,
        ...(parent && { parent }),
      }));
      const { refs } = await apiMutate("POST", "/counterparts", counterpartResponseSchema, {
        edition,
        refs: queries,
      });
      return new Map<string, Counterpart | null>(
        picks.map((pick, index) => [editionPickKey(pick), refs[index] ?? null]),
      );
    },
    retry: retryUnlessClientError,
  });
}
