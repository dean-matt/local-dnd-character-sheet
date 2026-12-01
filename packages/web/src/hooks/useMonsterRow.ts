import { catalogRowRecordSchema } from "@dnd/catalog";
import type { ContentRef } from "@dnd/character";
import { skipToken, useQuery } from "@tanstack/react-query";
import { apiGet } from "../lib/api.ts";
import { retryUnlessClientError } from "../lib/retryUnlessClientError.ts";

/** The catalog monster row `ref` names; nothing is read while it is null. */
export function useMonsterRow(ref: ContentRef | null) {
  return useQuery({
    queryKey: ["catalog", "monster", ref?.name, ref?.source],
    queryFn: ref
      ? () =>
          apiGet(
            `/catalog/monster/${encodeURIComponent(ref.name)}/${encodeURIComponent(ref.source)}`,
            catalogRowRecordSchema,
          )
      : skipToken,
    retry: retryUnlessClientError,
  });
}
