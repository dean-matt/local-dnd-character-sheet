import type { CharacterDefinition } from "@dnd/character";
import { useWatch } from "react-hook-form";
import { useRaceFeat } from "../../hooks/useRaceFeat.ts";
import { useIdentityCatalog } from "./useIdentityCatalog.ts";

/** What the draft's race or subrace offers as a feat, and the `feats` the draft holds. */
export function useDraftRaceFeat() {
  const [edition = "one", race, subrace, feats = []] = useWatch<
    CharacterDefinition,
    ["edition", "race", "subrace", "feats"]
  >({ name: ["edition", "race", "subrace", "feats"] });
  const { raceJson, raceRead } = useIdentityCatalog();
  return { feats, ...useRaceFeat({ edition, race, subrace, feats }, raceJson, raceRead) };
}
