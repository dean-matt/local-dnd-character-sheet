import type { RestoreChoice } from "../lib/restoreChoice.ts";

const LABEL = {
  slotLevel: "Spell slot level to expend",
  spellLevel: "Level of the spell",
  creature: "Creatures that accept",
  die: "Dice to spend",
  targetHitDie: "Hit Dice the target has",
};

/**
 * The slot or spell level, creature or die count a use's amount scales with, among the values
 * the sheet allows, and where the choice asks, whether the spell is a Necromancy spell.
 */
export function RestoreChoiceSelect({
  name,
  choice,
  value,
  onChange,
  necromancy = false,
  onNecromancy,
}: {
  name: string;
  choice: RestoreChoice | null;
  value: number;
  onChange: (value: number) => void;
  necromancy?: boolean;
  onNecromancy?: (necromancy: boolean) => void;
}) {
  if (!choice) return null;
  return (
    <>
      <select
        aria-label={`${LABEL[choice.unit]} for ${name}`}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="h-6 rounded-control border border-border bg-surface px-1 text-row"
      >
        {choice.values.map((each) => (
          <option key={each} value={each}>
            {choice.unit === "slotLevel" || choice.unit === "spellLevel" ? `Level ${each}` : each}
          </option>
        ))}
      </select>
      {choice.necromancy && onNecromancy && (
        <label className="flex items-center gap-1 text-row">
          <input
            type="checkbox"
            checked={necromancy}
            onChange={(event) => onNecromancy(event.target.checked)}
          />
          Necromancy spell
        </label>
      )}
    </>
  );
}
