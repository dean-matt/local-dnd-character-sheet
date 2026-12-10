const BADGE = {
  advantage: "ADV",
  disadvantage: "DIS",
  cancel: "ADV/DIS",
  critical: "CRIT",
} as const;

/**
 * The advantage or disadvantage a roll button rolls in, struck through where the two cancel, or
 * the critical hit a damage button rolls. A `conditional` one is offered but not on, drawn in
 * outline with an asterisk, because only the table knows whether its condition holds.
 */
export function ModeBadge({
  mode,
  conditional = false,
}: {
  mode: keyof typeof BADGE;
  conditional?: boolean;
}) {
  return (
    <span
      className={`rounded-chip border border-accent px-0.5 py-px font-semibold text-chip leading-none tracking-chip ${conditional ? "bg-surface text-accent-text" : "bg-accent text-white"} ${mode === "cancel" ? "line-through" : ""}`}
    >
      {BADGE[mode]}
      {conditional && "*"}
    </span>
  );
}
