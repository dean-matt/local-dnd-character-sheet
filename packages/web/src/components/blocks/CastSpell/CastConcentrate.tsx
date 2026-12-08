/**
 * The cast dialog's choice to concentrate, where the spell needs it. It stays ticked while the
 * spell is cast on the character, since the effect ends with the concentration.
 */
export function CastConcentrate({
  offered,
  checked,
  locked,
  onChange,
}: {
  offered: boolean;
  checked: boolean;
  locked: boolean;
  onChange: () => void;
}) {
  if (!offered) return null;
  return (
    <label className="flex items-center gap-2 text-row">
      <input
        type="checkbox"
        checked={checked}
        aria-disabled={locked}
        onChange={() => !locked && onChange()}
      />
      Concentrate
    </label>
  );
}
