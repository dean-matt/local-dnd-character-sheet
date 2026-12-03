/**
 * The controls a player reaches for every turn of a fight; the reference numbers stay on Abilities.
 * Add summon calls a creature into the fight, as the Companions page's Add does.
 */
import type { CharacterDerived, CharacterRecord } from "@dnd/character";
import { EmptyState } from "../../../EmptyState.tsx";
import { AddSummon } from "../AddSummon/AddSummon.tsx";
import { Actions } from "./Actions/Actions.tsx";
import { Attacks } from "./Attacks/Attacks.tsx";
import { BardicInspiration } from "./BardicInspiration/BardicInspiration.tsx";
import { Encounter } from "./Encounter/Encounter.tsx";
import { TurnEconomy } from "./TurnEconomy/TurnEconomy.tsx";

const BUTTON =
  "h-8 rounded-control border border-border bg-surface px-3 font-semibold text-row hover:bg-subtle";

export function CombatSection({
  character,
  derived,
}: {
  character: CharacterRecord | undefined;
  derived: CharacterDerived | undefined;
}) {
  if (!character || !derived) return <EmptyState>Combat isn't available yet.</EmptyState>;
  return (
    <div className="flex flex-col gap-3">
      <Encounter character={character} derived={derived} />
      <div className="flex">
        <AddSummon character={character} label="Add summon" className={BUTTON}>
          Add summon
        </AddSummon>
      </div>
      <TurnEconomy characterId={character.id} />
      <BardicInspiration characterId={character.id} />
      <Actions character={character} derived={derived} />
      <Attacks character={character} derived={derived} />
    </div>
  );
}
