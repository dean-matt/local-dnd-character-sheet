import { Info } from "lucide-react";
import type { ReactNode } from "react";
import { Popover } from "./Popover.tsx";

/**
 * A roll button and, where `info` is given, an info button inside one outline: the roll on the
 * left, then any `second` roll, then the info, which opens `info` as `name`'s breakdown. They stay
 * sibling buttons, since a button inside a button is invalid HTML. Without `outlined`, as when rolling
 * is off and each roll is plain text, nothing draws an outline, so nothing reads as a button
 * it is not.
 */
export function SplitRoll({
  name,
  info,
  wide,
  outlined,
  second,
  children,
}: {
  name: string;
  outlined: boolean;
  info?: ReactNode;
  /** Opens `info` as a `RollBreakdown`, which sets its own width and padding. */
  wide?: boolean;
  second?: ReactNode;
  children: ReactNode;
}) {
  const divided = outlined ? "border-border border-l" : "";
  return (
    <span
      className={`inline-flex shrink-0 items-stretch ${outlined ? "rounded-control border border-border bg-surface" : "gap-1"}`}
    >
      {children}
      {second && <span className={`flex ${divided}`}>{second}</span>}
      {info && (
        <span className={`flex text-muted ${divided}`}>
          <Popover
            trigger={
              <span className={`flex h-6 items-center ${outlined ? "px-1.5" : ""}`}>
                <Info size={14} aria-hidden="true" className="block" />
              </span>
            }
            triggerLabel={`${name} breakdown`}
            label={`${name} breakdown`}
            wide={wide}
            align="end"
          >
            {info}
          </Popover>
        </span>
      )}
    </span>
  );
}
