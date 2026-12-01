import { beastShapesResponseSchema } from "@dnd/catalog";
import type { CharacterDefinition, CharacterDerived } from "@dnd/character";
import { useQuery } from "@tanstack/react-query";
import { apiGet } from "../lib/api.ts";
import { retryUnlessClientError } from "../lib/retryUnlessClientError.ts";
import { useDisabledSources } from "./useDisabledSources.ts";

/** What a feature lets a beast be: Wild Shape's limits, and the largest size where one is capped. */
export type BeastLimits = NonNullable<CharacterDerived["wildShape"]> & {
  maxSize?: CharacterDerived["beastCompanions"][number]["maxSize"];
};

/** The catalog beasts of `edition` within `limits`, leaving out every source turned off. */
export function useBeastShapes(edition: CharacterDefinition["edition"], limits: BeastLimits) {
  const disabled = useDisabledSources();
  const params = new URLSearchParams({
    edition,
    maxCr: String(limits.maxCr),
    swim: String(limits.swim),
    fly: String(limits.fly),
  });
  if (limits.maxSize) params.set("maxSize", limits.maxSize);
  if (disabled.length > 0) params.set("exclude", disabled.join(","));
  return useQuery({
    queryKey: ["beasts", params.toString()],
    queryFn: () => apiGet(`/beasts?${params}`, beastShapesResponseSchema),
    retry: retryUnlessClientError,
  });
}
