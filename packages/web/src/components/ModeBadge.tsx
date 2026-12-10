const BADGE = {
  advantage: "ADV",
  disadvantage: "DIS",
  cancel: "ADV/DIS",
  critical: "CRIT",
} as const;

/**
 * The advantage or disadvantage a roll button rolls in, struck through where the two cancel, or
 * the critical hit a damage button rolls.
 */
export function ModeBadge({ mode }: { mode: keyof typeof BADGE }) {
  return (
    <span
      className={`rounded-chip bg-accent px-0.5 py-px font-semibold text-chip text-white leading-none tracking-chip ${mode === "cancel" ? "line-through" : ""}`}
    >
      {BADGE[mode]}
    </span>
  );
}
