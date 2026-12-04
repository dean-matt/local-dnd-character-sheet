import type { CharacterDefinition } from "@dnd/character";
import { type FeatOffers, featOffers, heldFrom, raceGrantor } from "../lib/originFeats.ts";
import { useOfferedFeats } from "./useOfferedFeats.ts";

/**
 * What the race or subrace the character holds offers as a feat, and the row granting it.
 * `json` is that row's catalog row and `read` is true once it has loaded; `offers` is absent
 * until then and until the feats load, so a half-read list never drops a held feat. A race
 * with no catalog row offers nothing.
 */
export function useRaceFeat(
  {
    edition,
    race,
    subrace,
    feats,
  }: Pick<CharacterDefinition, "edition" | "race" | "subrace" | "feats">,
  json: Record<string, unknown> | undefined,
  read: boolean,
) {
  const offered = useOfferedFeats(
    edition,
    heldFrom(feats, "race").map(({ ref }) => ref),
  );
  const offers: FeatOffers | undefined =
    read && offered
      ? json
        ? featOffers(json, offered)
        : { options: [], fixed: false }
      : undefined;
  return { grantor: raceGrantor(race, subrace), offers };
}
