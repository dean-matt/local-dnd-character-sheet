import { humanoidRacesResponseSchema } from "@dnd/catalog";
import { useQuery } from "@tanstack/react-query";
import { apiGet } from "../lib/api.ts";
import { retryUnlessClientError } from "../lib/retryUnlessClientError.ts";

/** The humanoid races the catalog knows, lowercase; fetched only while `enabled`. */
export function useHumanoidRaces(enabled: boolean) {
  return useQuery({
    queryKey: ["humanoid-races"],
    queryFn: () => apiGet("/humanoid-races", humanoidRacesResponseSchema),
    retry: retryUnlessClientError,
    enabled,
    staleTime: Number.POSITIVE_INFINITY,
  });
}
