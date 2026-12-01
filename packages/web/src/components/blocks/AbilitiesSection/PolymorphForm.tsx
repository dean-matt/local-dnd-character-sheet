import { monsterEntries } from "@dnd/catalog";
import { useCharacterState } from "../../../hooks/useCharacterState.ts";
import { RulesEntries } from "../../RulesEntries/RulesEntries.tsx";
import { FormCard } from "./FormCard.tsx";

/**
 * The monster another creature's spell, such as Polymorph, turned the character into: its whole
 * stat block, mental scores included, since the spell replaces them all.
 */
export function PolymorphForm({ characterId }: { characterId: string }) {
  const form = useCharacterState(characterId).data?.state.polymorph ?? null;
  return (
    <FormCard
      form={form}
      title={(name) => `Polymorphed into ${name}`}
      body={(monster) => <RulesEntries entries={monsterEntries(monster.json, monster.edition)} />}
    />
  );
}
