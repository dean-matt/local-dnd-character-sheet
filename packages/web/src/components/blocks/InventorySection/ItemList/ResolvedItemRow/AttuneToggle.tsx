import { TOGGLE_PILL } from "../../../../../lib/chipStyles.ts";
import { MergedLock } from "./MergedLock.tsx";

/** Presses to attune and again to end it; behind a lock while `merged` into a form. */
export function AttuneToggle({
  name,
  attuned,
  merged,
  onChange,
  busy,
}: {
  name: string;
  attuned: boolean;
  merged?: string | null;
  onChange: (attuned: boolean) => void;
  busy: boolean;
}) {
  const look = `${TOGGLE_PILL} ${attuned ? "border-accent bg-accent text-white" : "border-border bg-surface text-muted"}`;
  const text = attuned ? "Attuned" : "Attune";
  if (merged) {
    return (
      <MergedLock label={`${attuned ? "Attuned" : "Not attuned"}, ${name}`} form={merged}>
        <span className={look}>{text}</span>
      </MergedLock>
    );
  }
  return (
    <button
      type="button"
      aria-label={`Attuned, ${name}`}
      aria-pressed={attuned}
      aria-disabled={busy || undefined}
      onClick={() => onChange(!attuned)}
      className={look}
    >
      {text}
    </button>
  );
}
