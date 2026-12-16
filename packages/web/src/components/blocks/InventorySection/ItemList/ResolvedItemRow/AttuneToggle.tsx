import { TOGGLE_PILL } from "../../../../../lib/chipStyles.ts";

/** Presses to attune and again to end it; disabled while `locked` by a form, keeping its state. */
export function AttuneToggle({
  name,
  attuned,
  locked,
  onChange,
  busy,
}: {
  name: string;
  attuned: boolean;
  locked: boolean;
  onChange: (attuned: boolean) => void;
  busy: boolean;
}) {
  const look = `${TOGGLE_PILL} ${attuned ? "border-accent bg-accent text-white" : "border-border bg-surface text-muted"}`;
  const text = attuned ? "Attuned" : "Attune";
  if (locked) {
    return (
      <button
        type="button"
        aria-label={`Attuned, ${name}`}
        aria-pressed={attuned}
        disabled
        className={`${look} cursor-not-allowed opacity-50`}
      >
        {text}
      </button>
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
