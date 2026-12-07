import type { CharacterDerived } from "@dnd/character";
import { Check, Dices } from "lucide-react";
import { useState } from "react";
import { useAnnouncedStateWrite } from "../../../hooks/useAnnouncedStateWrite.ts";
import { useCharacterState } from "../../../hooks/useCharacterState.ts";
import { useFeatureRestore } from "../../../hooks/useFeatureRestore.ts";
import { useRolling } from "../../../hooks/useRolling.ts";
import {
  choiceBlocked,
  chosenValue,
  restoreChoice,
  restoresWithoutUse,
} from "../../../lib/restoreChoice.ts";
import { Announcer } from "../../Announcer.tsx";
import { PoolButton } from "../../PoolButton.tsx";
import { RestoreChoiceSelect } from "../../RestoreChoiceSelect.tsx";
import { RestoreResults } from "../../RestoreResults.tsx";

/**
 * Rolls what a feature without uses restores, with the choice an amount per choice asks for,
 * as one announced state write. Dice drawn from a class pool are spent from it.
 */
export function FeatureRestoreUse({
  characterId,
  derived,
  name,
  source,
  plain,
}: {
  characterId: string;
  derived: CharacterDerived | undefined;
  name: string;
  source: string;
  plain: boolean;
}) {
  const state = useCharacterState(characterId);
  const replace = useAnnouncedStateWrite(characterId);
  const { restore, entry } = useFeatureRestore(characterId);
  const rolling = useRolling();
  const [picked, setPicked] = useState<number | null>(null);
  if (!derived || !state.isSuccess || !restoresWithoutUse(derived, { name }, source, plain)) {
    return null;
  }

  const stored = state.data.state;
  const choice = restoreChoice(derived, stored, { name, source });
  const count = chosenValue(choice, picked);
  const blocked = choiceBlocked(choice);
  const entering = entry(derived, { name, source }, count);

  return (
    <span className="flex items-center gap-1.5">
      <RestoreChoiceSelect name={name} choice={choice} value={count} onChange={setPicked} />
      <RestoreResults name={name} entry={entering} />
      <PoolButton
        icon={rolling ? Dices : Check}
        label={`${rolling ? "Roll" : "Apply"} ${name}`}
        tooltip={rolling ? "Roll" : "Apply"}
        disabled={replace.writing || blocked !== null || entering.waiting}
        onPress={async () => {
          const restored = restore(derived, { name, source }, stored, count);
          const text = restored.text.map((part) => `${part}.`).join(" ");
          if (await replace.write(restored.state, text)) restored.log();
        }}
      />
      {blocked && <span className="text-muted text-row">{blocked}</span>}
      {replace.error && (
        <span role="alert" className="text-error text-row">
          {name} was not changed: {replace.error.message}
        </span>
      )}
      <Announcer announced={replace.announced} />
    </span>
  );
}
