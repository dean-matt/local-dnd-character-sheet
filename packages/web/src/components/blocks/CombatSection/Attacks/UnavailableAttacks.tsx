import { ChevronRight, Lock } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { AttacksLocked } from "./attacksLocked.ts";

/**
 * The character's own attacks while a form holds it: a collapsed group named `label` and
 * counting `count`, which expands to `why` and the attack rows, dimmed and locked.
 */
export function UnavailableAttacks({
  label,
  why,
  count,
  children,
}: {
  label: string;
  why: string;
  count: number;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const rows = useId();
  return (
    <>
      <tbody>
        <tr className="border-border border-t">
          <td colSpan={5} className="px-0.5 py-1.5">
            <button
              type="button"
              aria-expanded={open}
              aria-controls={rows}
              onClick={() => setOpen(!open)}
              className="flex min-h-6 items-center gap-1 text-muted text-row hover:text-ink"
            >
              <ChevronRight
                aria-hidden="true"
                size={14}
                className={open ? "rotate-90" : undefined}
              />
              <Lock aria-hidden="true" size={12} />
              {label} ({count})
            </button>
            {open && <p className="text-label text-muted">{why}</p>}
          </td>
        </tr>
      </tbody>
      <tbody id={rows}>
        {open && <AttacksLocked.Provider value={true}>{children}</AttacksLocked.Provider>}
      </tbody>
    </>
  );
}
