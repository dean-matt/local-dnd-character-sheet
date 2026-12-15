import { Lock } from "lucide-react";
import type { ReactNode } from "react";
import { Popover } from "../../../Popover.tsx";
import { NoteColumn } from "../../NoteColumn.tsx";

/**
 * An action as `children` render it, or, where the held form rules it out, dimmed beside a lock
 * that states `reason` on hover or focus.
 */
export function LockedAction({
  name,
  reason,
  children,
}: {
  name: string;
  reason: string | null;
  children: ReactNode;
}) {
  if (!reason) return children;
  return (
    <>
      <span className="opacity-50">{children}</span>
      <span className="ml-1 text-muted">
        <Popover
          trigger={<Lock aria-hidden="true" size={12} />}
          triggerLabel={`Why ${name} is unavailable`}
          label={name}
          wide
        >
          <NoteColumn title="Locked">
            <p>{reason}</p>
          </NoteColumn>
        </Popover>
      </span>
    </>
  );
}
