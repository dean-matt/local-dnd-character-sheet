import type { ReactNode } from "react";

/** A roll option the player turns on or off, such as Flanking or Divine Smite. */
export function OptionToggle({
  pressed,
  onToggle,
  label,
  title,
  disabled,
  children,
}: {
  pressed: boolean;
  onToggle: (on: boolean) => void;
  /** The accessible name, where the visible text leaves out the option's condition. */
  label?: string;
  title?: string;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={label}
      title={title}
      disabled={disabled}
      onClick={() => onToggle(!pressed)}
      className="min-h-6 cursor-pointer rounded-pill border border-border bg-surface px-2 text-label aria-pressed:border-accent aria-pressed:bg-accent-tint aria-pressed:text-accent-text disabled:cursor-not-allowed disabled:opacity-50"
    >
      {children}
    </button>
  );
}
