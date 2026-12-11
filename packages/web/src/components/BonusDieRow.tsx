import { Check } from "lucide-react";
import { useState } from "react";
import { ExtraDieInput } from "./ExtraDieInput.tsx";

/**
 * The die a player adds from outside the sheet, such as Bless's +1d4. It reads as an option row:
 * ticking it swaps the hint on the right for the field, in the same place, and unticking clears it.
 */
export function BonusDieRow({
  label,
  value,
  onChange,
  error,
  describedBy,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  describedBy?: string;
}) {
  const [open, setOpen] = useState(value !== "");
  return (
    <div className="flex items-start gap-2">
      <button
        type="button"
        aria-pressed={open}
        aria-label="Bonus die"
        onClick={() => {
          if (open) onChange("");
          setOpen(!open);
        }}
        className="flex min-w-0 flex-1 cursor-pointer items-start gap-2 text-left"
      >
        <span
          aria-hidden="true"
          className={`mt-0.5 flex size-3.5 shrink-0 items-center justify-center rounded-chip border-[1.5px] text-white ${open ? "border-accent bg-accent" : "border-border"}`}
        >
          {open && <Check size={10} strokeWidth={3} />}
        </span>
        <span>
          Bonus die
          <span className="block text-label text-muted">Bless, Guidance, Bane</span>
        </span>
      </button>
      {open ? (
        <ExtraDieInput
          label={label}
          value={value}
          onChange={onChange}
          error={error}
          describedBy={describedBy}
        />
      ) : (
        <span aria-hidden="true" className="font-semibold text-muted">
          +1d4
        </span>
      )}
    </div>
  );
}
