import { conditionFailures } from "@dnd/character";
import { useState } from "react";
import { useCharacterState } from "../../hooks/useCharacterState.ts";
import { useRollAndRecord } from "../../hooks/useRollAndRecord.ts";
import { useRollingFor } from "../../hooks/useRollingFor.ts";
import { CHIP, CONDITIONAL_CHIP } from "../../lib/chipStyles.ts";
import { Popover } from "../Popover.tsx";
import { NoteColumn } from "./NoteColumn.tsx";

/** The automatic failures held conditions offer on the check, while the sheet rolls. */
export function FailureChips({ roll, origin }: { roll: string; origin: string }) {
  const characterId = useRollingFor();
  const conditions = useCharacterState(characterId ?? "").data?.state.conditions;
  const { roll: record } = useRollAndRecord(characterId ?? "");
  const [heard, setHeard] = useState("");
  if (characterId === null) return null;
  return conditionFailures("check", conditions).map(({ source, condition }) => (
    <span key={source} className="flex items-center">
      <Popover
        trigger={
          <span className={`${CHIP} ${CONDITIONAL_CHIP} inline-block whitespace-nowrap leading-3`}>
            FAIL*
          </span>
        }
        triggerLabel={`${roll}: fails ${condition} (${source})`}
        label={`${roll} automatic failure`}
        wide
      >
        <NoteColumn title="Automatic failure">
          <p>
            Fails {condition} ({source})
          </p>
          <button
            type="button"
            onClick={() => {
              setHeard("");
              record("0", { label: roll, type: "check", origin, fails: source }, (_, logged) =>
                setHeard(`${roll}: automatic failure, ${source}${logged ? "" : ", not logged"}`),
              );
            }}
            className="self-start rounded-control border border-border px-2 py-0.5 font-semibold hover:bg-subtle"
          >
            Log failure
          </button>
        </NoteColumn>
      </Popover>
      <span role="status" className="sr-only">
        {heard}
      </span>
    </span>
  ));
}
