import { TOGGLE_PILL } from "../../../../lib/chipStyles.ts";

/** Drinks a carried consumable on the character, applying its healing or temporary hit points. */
export function ItemDrink({
  name,
  busy,
  onDrink,
}: {
  name: string;
  busy: boolean;
  onDrink: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={`Drink ${name}`}
      aria-disabled={busy || undefined}
      onClick={() => {
        if (!busy) onDrink();
      }}
      className={`${TOGGLE_PILL} border-border bg-surface text-ink`}
    >
      Drink
    </button>
  );
}
