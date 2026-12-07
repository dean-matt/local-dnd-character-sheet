import type { RollOption } from "@dnd/character";

/**
 * The bonuses held features offer on the initiative roll, each a checkbox the player ticks
 * where its condition holds; the roll adds each one ticked.
 */
export function InitiativeOptions({
  options,
  taken,
  onTaken,
}: {
  options: readonly RollOption[];
  taken: readonly string[];
  onTaken: (taken: string[]) => void;
}) {
  return options.map(({ source, dice, value, condition }) => (
    <label key={source} className="flex items-center gap-1.5 text-row">
      <input
        type="checkbox"
        checked={taken.includes(source)}
        onChange={(event) =>
          onTaken(
            event.target.checked ? [...taken, source] : taken.filter((each) => each !== source),
          )
        }
      />
      <span>
        {source} +{dice ?? value}
        <span className="text-muted"> {condition}</span>
      </span>
    </label>
  ));
}
