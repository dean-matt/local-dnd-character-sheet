/**
 * The cast dialog's choice to cast a spell on the character, applying its ongoing effect, and
 * which effect where the spell offers several. Nothing shows for a spell that records none.
 */
export function CastEffects({
  effects,
  applied,
  effect,
  onApplied,
  onEffect,
}: {
  effects: readonly { name: string; choice?: string }[];
  applied: boolean;
  effect: string;
  onApplied: (applied: boolean) => void;
  onEffect: (effect: string) => void;
}) {
  if (effects.length === 0) return null;
  return (
    <>
      <label className="flex items-center gap-2 text-row">
        <input type="checkbox" checked={applied} onChange={() => onApplied(!applied)} />
        Cast on me, applying its effect
      </label>
      {applied && effects.length > 1 && (
        <label className="flex flex-col gap-1 text-row">
          Effect
          <select
            value={effect}
            onChange={(event) => onEffect(event.target.value)}
            className="min-h-11 rounded-control border border-border bg-surface px-2"
          >
            {effects.map(({ name, choice }) => (
              <option key={name} value={name}>
                {choice ?? name}
              </option>
            ))}
          </select>
        </label>
      )}
    </>
  );
}
