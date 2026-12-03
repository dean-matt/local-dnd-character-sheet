import { displayName, type EditionChoice, type EditionPick, editionPickKey } from "@dnd/character";
import { useHomebrewNames } from "../../../hooks/useHomebrewNames.ts";
import { PICK_LABEL } from "./pickLabels.ts";

export interface ChosenPicksProps {
  picks: readonly EditionPick[];
  choices: ReadonlyMap<string, EditionChoice>;
  /** Takes the choice back, so the pick waits on the player again. */
  onUndo: (pick: EditionPick) => void;
}

/** What the player chose for each pick with no counterpart, each with a way to choose again. */
export function ChosenPicks({ picks, choices, onUndo }: ChosenPicksProps) {
  const names = useHomebrewNames();
  if (choices.size === 0) return null;
  return (
    <section>
      <h3 className="mb-1 font-semibold text-row">Your choices</h3>
      <ul className="flex flex-col gap-1">
        {[...choices].map(([key, choice]) => {
          const pick = picks.find((each) => editionPickKey(each) === key);
          const was = pick ? `${PICK_LABEL[pick.type]}: ${pick.ref.name}` : key;
          return (
            <li key={key} className="flex flex-wrap items-center gap-2 text-row">
              <span>
                {was} {choice ? `becomes ${displayName(choice, names)}` : "is removed"}
              </span>
              <button
                type="button"
                onClick={() => pick && onUndo(pick)}
                aria-label={`Choose again for ${was}`}
                className="text-muted text-row underline hover:text-ink"
              >
                Choose again
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
