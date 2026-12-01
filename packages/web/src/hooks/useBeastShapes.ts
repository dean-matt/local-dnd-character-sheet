import { beastShapesResponseSchema } from "@dnd/catalog";
import type { CharacterDefinition, CharacterDerived } from "@dnd/character";
import { useQuery } from "@tanstack/react-query";
import { apiGet } from "../lib/api.ts";
import { retryUnlessClientError } from "../lib/retryUnlessClientError.ts";
import { useDisabledSources } from "./useDisabledSources.ts";

/** The catalog beasts of `edition` within a Wild Shape's limits, leaving out every source turned off. */
export function useBeastShapes(
  edition: CharacterDefinition["edition"],
  limits: NonNullable<CharacterDerived["wildShape"]>,
) {
  const disabled = useDisabledSources();
  const params = new URLSearchParams({
    edition,
    maxCr: String(limits.maxCr),
    swim: String(limits.swim),
    fly: String(limits.fly),
  });
  if (disabled.length > 0) params.set("exclude", disabled.join(","));
  return useQuery({
    queryKey: ["beasts", params.toString()],
    queryFn: () => apiGet(`/beasts?${params}`, beastShapesResponseSchema),
    retry: retryUnlessClientError,
  });
}
