import { Info } from "lucide-react";
import type { ReactNode } from "react";
import { Popover } from "../../../Popover.tsx";

/**
 * A roll button and, where `info` is given, an info button inside one outline: the roll on the
 * left, the info on the right, which opens `info` as `name`'s breakdown. The two stay sibling
 * buttons, since a button inside a button is invalid HTML.
 */
export function SplitRoll({
  name,
  info,
  children,
}: {
  name: string;
  info?: ReactNode;
  children: ReactNode;
}) {
  return (
    <span className="inline-flex shrink-0 items-stretch rounded-control border border-accent bg-surface text-accent-text">
      {children}
      {info && (
        <span className="flex border-accent border-l">
          <Popover
            trigger={
              <span className="flex h-6.5 items-center px-1.5">
                <Info size={14} aria-hidden="true" className="block" />
              </span>
            }
            triggerLabel={`${name} breakdown`}
            label={`${name} breakdown`}
          >
            {info}
          </Popover>
        </span>
      )}
    </span>
  );
}
