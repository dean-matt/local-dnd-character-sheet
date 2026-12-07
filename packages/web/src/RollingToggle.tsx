import { useId } from "react";
import { useRolling } from "./hooks/useRolling.ts";
import { setRolling } from "./lib/rolling.ts";

const OPTIONS = [
  { on: true, label: "On" },
  { on: false, label: "Off" },
];

export function RollingToggle() {
  const rolling = useRolling();
  const hintId = useId();

  return (
    <fieldset aria-describedby={hintId} className="m-0 min-w-0 border-0 p-0">
      <legend className="mb-2.5 p-0 font-semibold text-label text-muted uppercase tracking-label">
        Rolling
      </legend>
      <div className="flex gap-1.5 rounded-card bg-subtle p-1">
        {OPTIONS.map(({ on, label }) => (
          <button
            key={label}
            type="button"
            aria-pressed={rolling === on}
            onClick={() => setRolling(on)}
            className="flex-1 rounded-control py-1.75 font-semibold text-body text-muted aria-pressed:bg-surface aria-pressed:text-ink"
          >
            {label}
          </button>
        ))}
      </div>
      <p id={hintId} className="mt-1.5 text-label text-muted">
        {rolling
          ? "The sheet rolls dice and keeps a roll log."
          : "For physical dice: the sheet asks for each result instead."}
      </p>
    </fieldset>
  );
}
