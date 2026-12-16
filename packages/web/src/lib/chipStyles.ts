/** The shape every chip shares, whatever its colors. */
export const CHIP = "rounded-chip border px-1.25 py-0.5 font-bold text-chip tracking-chip";

/** A chip whose effect holds only where the table says its condition does. */
export const CONDITIONAL_CHIP = "border-accent bg-surface text-accent-text";

/**
 * A roll mode's chip: advantage in the accent, disadvantage in ink, which is no accent and
 * implies no failure, and a cancel in gray, since the roll is normal. The outline is the
 * conditional form, in the same color.
 */
export const MODE_FILL = {
  advantage: "border-accent bg-accent text-white",
  disadvantage: "border-ink bg-ink text-surface",
  cancel: "border-border bg-subtle text-secondary",
} as const;

export const MODE_OUTLINE = {
  advantage: CONDITIONAL_CHIP,
  disadvantage: "border-ink bg-surface text-ink",
  cancel: "border-secondary bg-surface text-secondary",
} as const;

export const PILL = "rounded-pill border border-border bg-subtle px-2.5 py-1 text-row";

/** A pill a row presses to set a flag, such as Attuned or Prepared. */
export const TOGGLE_PILL =
  "rounded-pill border px-2 py-0.5 font-bold text-chip leading-3 tracking-chip uppercase";

/** The track a segmented toggle's parts sit in, such as a weapon's grip, lighter while `locked`. */
export const segments = (locked = false) =>
  `flex gap-0.5 rounded-pill p-px ${locked ? "bg-border/60" : "bg-border"}`;

const SEGMENT =
  "relative rounded-pill before:absolute before:-inset-y-1 before:inset-x-0 px-2 py-0.5 font-bold text-chip leading-3 tracking-chip";

/**
 * One part of a segmented toggle, filled while it holds the current choice. A `locked` toggle
 * fills gray rather than the accent, so its state stays legible without reading as pressable.
 */
export function segment(pressed: boolean, locked = false) {
  if (locked) {
    const look = pressed ? "bg-muted text-surface" : "bg-transparent text-muted/60";
    return `${SEGMENT} ${look} cursor-not-allowed`;
  }
  return pressed ? `${SEGMENT} bg-accent text-white` : `${SEGMENT} bg-transparent text-muted`;
}

/** A pill pressed to choose it, such as one option among a few or a spell to prepare. */
export const PRESS_PILL =
  "rounded-pill border border-border px-3 py-1 font-semibold text-row aria-pressed:border-accent aria-pressed:bg-accent-tint";

/** The heading over a list of picks, such as Cantrips. */
export const PICK_HEADING = "font-semibold text-label text-muted uppercase tracking-label";
