import { TOGGLE_PILL } from "../../../../lib/chipStyles.ts";

/** Uses an item's recorded effect on the character: the effect runs and what the use spends is spent. */
export function ItemActivate({
  name,
  busy,
  onActivate,
}: {
  name: string;
  busy: boolean;
  onActivate: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={`Activate ${name}`}
      aria-disabled={busy || undefined}
      onClick={() => {
        if (!busy) onActivate();
      }}
      className={`${TOGGLE_PILL} border-border bg-surface text-ink`}
    >
      Activate
    </button>
  );
}
