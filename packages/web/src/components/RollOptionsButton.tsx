import { SlidersHorizontal } from "lucide-react";
import type { ReactNode } from "react";
import { CountBadge } from "./CountBadge.tsx";
import { Popover } from "./Popover.tsx";

/** The button that opens a row's Roll options popover, counting the options on in a chip. */
export function RollOptionsButton({
  name,
  on,
  size,
  children,
}: {
  name: string;
  on: number;
  /** The button's square size class, matching the row's roll buttons. */
  size: string;
  /** The popover's content: the element the row's rolls put their options in. */
  children: ReactNode;
}) {
  return (
    <Popover
      wide
      align="end"
      hover={false}
      label={`${name} roll options`}
      triggerLabel={`${name} roll options${on > 0 ? ` (${on} on)` : ""}`}
      trigger={
        <span
          className={`relative flex ${size} shrink-0 cursor-pointer items-center justify-center rounded-control border bg-surface ${on > 0 ? "border-accent text-accent-text" : "border-border text-muted"} in-aria-expanded:border-accent in-aria-expanded:bg-accent-tint`}
        >
          <SlidersHorizontal size={14} aria-hidden="true" />
          <CountBadge count={on} className="-top-1.5 -right-1.5" />
        </span>
      }
    >
      {children}
    </Popover>
  );
}
