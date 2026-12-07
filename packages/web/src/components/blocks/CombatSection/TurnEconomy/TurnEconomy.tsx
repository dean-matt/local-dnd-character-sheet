import {
  addedActionToggled,
  type CharacterDerived,
  type CharacterState,
  grantedActionToggled,
  TURN_LABELS,
  TURN_MARKS,
  turnMarkToggled,
  turnReset,
} from "@dnd/character";
import { Info } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { useAnnouncedStateWrite } from "../../../../hooks/useAnnouncedStateWrite.ts";
import { useCharacterState } from "../../../../hooks/useCharacterState.ts";
import { Announcer } from "../../../Announcer.tsx";
import { Card } from "../../../Card.tsx";

const BUTTON =
  "h-8 rounded-control border border-border bg-surface px-3 font-semibold text-row hover:bg-subtle aria-disabled:cursor-not-allowed aria-disabled:opacity-50";

type Toggle = {
  key: string;
  label: string;
  /** What the action can be used for, where it is limited. */
  note?: string;
  spent: boolean;
  toggled: () => CharacterState;
};

/** What an extra action a feature grants every turn allows, in words. */
const allowed = (only: readonly string[] | null) =>
  only === null ? "Any action" : `Only ${only.join(", ")}`;

/**
 * The Turn Economy card: whether the action, each action a feature added, each extra action a
 * feature grants every turn such as Haste's with the actions it allows, the bonus action,
 * reaction and movement are spent this turn. Spent is shown by the word and a strike-through,
 * never colour alone. Each toggle and the reset is one state write, announced once it lands;
 * the reset also drops the added actions.
 */
export function TurnEconomy({
  characterId,
  derived,
}: {
  characterId: string;
  derived: Pick<CharacterDerived, "turn">;
}) {
  const tooltipId = useId();
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => {
    const dismiss = (event: KeyboardEvent) => event.key === "Escape" && setDismissed(true);
    window.addEventListener("keydown", dismiss);
    return () => window.removeEventListener("keydown", dismiss);
  }, []);
  const play = useCharacterState(characterId);
  const replace = useAnnouncedStateWrite(characterId);
  if (!play.data) return null;
  const state = play.data.state;
  const busy = replace.writing;
  const anySpent =
    TURN_MARKS.some((mark) => state.turn[mark]) ||
    state.turn.addedActions.length > 0 ||
    state.turn.features.length > 0;
  const toggles: Toggle[] = TURN_MARKS.flatMap((mark) => [
    {
      key: mark,
      label: TURN_LABELS[mark],
      spent: state.turn[mark],
      toggled: () => turnMarkToggled(state, mark),
    },
    ...(mark === "action"
      ? state.turn.addedActions.map((spent, index) => ({
          key: `action-${index + 2}`,
          label: `${TURN_LABELS.action} ${index + 2}`,
          spent,
          toggled: () => addedActionToggled(state, index),
        }))
      : []),
    ...(mark === "action"
      ? derived.turn.grantedActions.map(({ feature, only }) => ({
          key: `granted-${feature}`,
          label: feature,
          note: allowed(only),
          spent: state.turn.features.includes(feature),
          toggled: () => grantedActionToggled(state, feature),
        }))
      : []),
  ]);

  function toggle({ label, spent, toggled }: Toggle) {
    if (busy) return;
    replace.write(toggled(), `${label} ${spent ? "available" : "spent"}`);
  }

  return (
    <Card
      title="Turn Economy"
      action={
        <button
          type="button"
          aria-disabled={busy || !anySpent}
          onClick={() =>
            anySpent && !busy && replace.write(turnReset(state), "Turn marks reset, all available")
          }
          className="font-semibold text-label hover:underline aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
        >
          Reset
        </button>
      }
    >
      <ul className="flex flex-wrap gap-2">
        {toggles.map((item) => (
          <li
            key={item.key}
            className="group relative"
            onMouseEnter={() => setDismissed(false)}
            onFocus={() => setDismissed(false)}
          >
            <button
              type="button"
              aria-pressed={item.spent}
              aria-disabled={busy}
              aria-describedby={item.note ? `${tooltipId}-${item.key}` : undefined}
              onClick={() => toggle(item)}
              className={`${BUTTON} ${item.spent ? "text-muted line-through" : ""}`}
            >
              {item.label}
              <span className="ml-1.5 font-normal">{item.spent ? "spent" : "available"}</span>
              {item.note && <Info aria-hidden="true" size={14} className="ml-1.5 inline" />}
            </button>
            {item.note && (
              <span
                id={`${tooltipId}-${item.key}`}
                role="tooltip"
                data-dismissed={dismissed}
                className="data-[dismissed=true]:hidden! absolute top-full left-0 z-10 mt-1 hidden w-max max-w-64 rounded-control border border-border bg-surface px-2 py-1 text-row shadow group-focus-within:block group-hover:block"
              >
                {item.note}
              </span>
            )}
          </li>
        ))}
      </ul>
      <Announcer announced={replace.announced} />
    </Card>
  );
}
