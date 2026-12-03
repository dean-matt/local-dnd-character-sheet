/**
 * The Inventory page: the gear a form has merged, what the character carries against what
 * they can, the attunement slots in use, their coins, then every item split into Weapons,
 * Armor and Gear by its type. The load and each weapon's attack come off the derived block,
 * and every item, with the numbers it changes, off `/characters/{id}/inventory`; the page
 * only decides which of those a merged item still holds. Every edit it makes, from a coin to
 * an attunement, writes the definition, so undo reaches each one.
 */
import type { CharacterDerived, CharacterRecord } from "@dnd/character";
import { EmptyState } from "../../../EmptyState.tsx";
import { AttunementCard } from "./AttunementCard.tsx";
import { CarryingCard } from "./CarryingCard.tsx";
import { CurrencyCard } from "./CurrencyCard.tsx";
import { ItemList } from "./ItemList/ItemList.tsx";
import { MergedGearNote } from "./MergedGearNote.tsx";

export function InventorySection({
  character,
  derived,
}: {
  character: CharacterRecord | undefined;
  derived: CharacterDerived | undefined;
}) {
  if (!character) return <EmptyState>Inventory isn't available yet.</EmptyState>;
  return (
    <div className="flex flex-col gap-3">
      <MergedGearNote id={character.id} name={character.definition.name} />
      {/* Currency's track sizes to its five coins unwrapped, so it joins the row only at xl,
          where the two narrower cards still fit their longest label and value. Until they
          load, it spans the row rather than squeezing into the first track. Each card
          stretches to its row's height, Currency through its wrapper's own grid. */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
        {derived && <CarryingCard character={character} derived={derived} />}
        {derived && <AttunementCard character={character} derived={derived} />}
        <div className={`grid sm:col-span-2 ${derived ? "xl:col-span-1" : "xl:col-span-3"}`}>
          <CurrencyCard characterId={character.id} money={character.definition.money} />
        </div>
      </div>
      <ItemList character={character} derived={derived} />
    </div>
  );
}
