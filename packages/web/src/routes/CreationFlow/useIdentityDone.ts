import { type CharacterDefinition, characterDefinitionSchema } from "@dnd/character";
import { useWatch } from "react-hook-form";
import { type FeatOffers, heldFrom, heldFromBackground } from "../../lib/originFeats.ts";
import { raceChoices } from "../../lib/raceChoices.ts";
import { takenPlain } from "../../lib/subraceItems.ts";
import { stepOf } from "./creationSteps.ts";
import { useBackgroundFeats } from "./useBackgroundFeats.ts";
import { useDraftRaceFeat } from "./useDraftRaceFeat.ts";
import { useIdentityCatalog } from "./useIdentityCatalog.ts";

const awaitsPick = (offers: FeatOffers | undefined, held: readonly unknown[]) =>
  offers !== undefined && !offers.fixed && offers.options.length > 0 && held.length === 0;

/**
 * Whether the Identity step is finished: Finish would find no fault in a value it sets, and
 * the race leaves nothing open — a subrace where it has subraces and no plain variant, a
 * size where it offers more than one, a resistance where it offers a choice. A typed race
 * leaves nothing to ask. A background offering a choice of feats waits for its pick.
 */
export function useIdentityDone(): boolean {
  const values = useWatch<CharacterDefinition>();
  const { catalogRace, subraces, subraceRow, raceJson, raceRead } = useIdentityCatalog();
  const backgroundFeats = useBackgroundFeats();
  const raceFeat = useDraftRaceFeat();
  const parsed = characterDefinitionSchema.safeParse(values);
  const faulted = parsed.error?.issues.some(
    (issue) => stepOf(String(issue.path[0] ?? ""))?.slug === "identity",
  );
  if (faulted) return false;
  const { offers, feats } = backgroundFeats;
  if (awaitsPick(offers, heldFromBackground(feats))) return false;
  if (
    !raceRead ||
    awaitsPick(raceFeat.grantor && raceFeat.offers, heldFrom(raceFeat.feats, "race"))
  )
    return false;
  if (
    catalogRace &&
    (values.subrace ? subraceRow === undefined : !takenPlain(subraces.data?.items ?? []))
  )
    return false;
  const { sizes, resistances } = raceChoices(raceJson);
  if (sizes.length > 0 && !sizes.some((size) => size === values.size)) return false;
  return resistances.length === 0 || resistances.includes(values.raceResistance ?? "");
}
