import { SlidersHorizontal } from "lucide-react";
import { CountBadge } from "./CountBadge.tsx";

/** The button that opens a row's Roll options panel, counting the options on in a chip. */
export function RollOptionsButton({
  name,
  on,
  open,
  panelId,
  onToggle,
  size,
}: {
  name: string;
  on: number;
  open: boolean;
  panelId: string;
  onToggle: () => void;
  /** The button's square size class, matching the row's roll buttons. */
  size: string;
}) {
  return (
    <button
      type="button"
      aria-label={`${name} roll options${on > 0 ? ` (${on} on)` : ""}`}
      aria-expanded={open}
      aria-controls={open ? panelId : undefined}
      onClick={onToggle}
      className={`relative flex ${size} shrink-0 cursor-pointer items-center justify-center rounded-control border ${open || on > 0 ? "border-accent text-accent-text" : "border-border text-muted"} ${open ? "bg-accent-tint" : "bg-surface"}`}
    >
      <SlidersHorizontal size={14} aria-hidden="true" />
      <CountBadge count={on} className="-top-1.5 -right-1.5" />
    </button>
  );
}
