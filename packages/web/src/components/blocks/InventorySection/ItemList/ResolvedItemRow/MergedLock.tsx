import type { ReactNode } from "react";
import { Popover } from "../../../../Popover.tsx";

const REASON = "Gear can't change hands until the form ends.";

/**
 * The control `children` draws, dimmed and inert, for gear merged into the form `form`: hovering
 * or focusing it states why. `label` names the control as its live version does.
 */
export function MergedLock({
  label,
  form,
  children,
}: {
  label: string;
  form: string;
  children: ReactNode;
}) {
  return (
    <Popover
      trigger={<span className="flex cursor-not-allowed opacity-50">{children}</span>}
      triggerLabel={`${label}, merged into ${form}`}
      label={`Merged into ${form}`}
    >
      {REASON}
    </Popover>
  );
}
