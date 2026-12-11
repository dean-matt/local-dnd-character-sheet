import { Check } from "lucide-react";
import type { ReactNode } from "react";

/**
 * A roll option the player turns on or off, as a row of a Roll options column: a checkbox, the
 * name with its condition beneath and, on the right, what it adds. `children` sit under the row.
 */
export function OptionRow({
  pressed,
  onToggle,
  name,
  condition,
  value,
  label,
  disabled,
  children,
}: {
  pressed: boolean;
  onToggle: (on: boolean) => void;
  name: ReactNode;
  condition?: string;
  value?: string;
  /** The accessible name, where the visible text leaves out the option's condition. */
  label?: string;
  disabled?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        aria-pressed={pressed}
        aria-label={label}
        disabled={disabled}
        onClick={() => onToggle(!pressed)}
        className="flex w-full cursor-pointer items-start gap-2 text-left disabled:cursor-not-allowed disabled:opacity-50"
      >
        <span
          aria-hidden="true"
          className={`mt-0.5 flex size-3.5 shrink-0 items-center justify-center rounded-chip border-[1.5px] text-white ${pressed ? "border-accent bg-accent" : "border-border"}`}
        >
          {pressed && <Check size={10} strokeWidth={3} />}
        </span>
        <span className="min-w-0 flex-1">
          {name}
          {condition && <span className="block text-label text-muted">{condition}</span>}
        </span>
        {value && <span className="font-semibold">{value}</span>}
      </button>
      {children}
    </div>
  );
}
