import { summonsResponseSchema } from "@dnd/catalog";
import type { ContentRef } from "@dnd/character";
import { skipToken, useQuery } from "@tanstack/react-query";
import { apiGet } from "../lib/api.ts";
import { retryUnlessClientError } from "../lib/retryUnlessClientError.ts";

/** The catalog monsters the spell `spell` summons; nothing is read while it is null. */
export function useSummons(spell: ContentRef | null) {
  return useQuery({
    queryKey: ["summons", spell?.name, spell?.source],
    queryFn: spell
      ? () =>
          apiGet(
            `/summons?${new URLSearchParams({ spell: spell.name, source: spell.source })}`,
            summonsResponseSchema,
          )
      : skipToken,
    retry: retryUnlessClientError,
  });
}
