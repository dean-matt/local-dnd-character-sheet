import { typedResult } from "../lib/typedRoll.ts";

/** The number a player types in place of a roll, such as the face a physical die showed. */
export function ResultInput({
  label,
  value,
  onChange,
  min,
  max,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  min: number;
  max: number;
  placeholder?: string;
}) {
  return (
    <input
      type="number"
      aria-label={label}
      aria-invalid={value !== "" && typedResult(value, min, max) === undefined}
      min={min}
      max={max}
      step={1}
      placeholder={placeholder ?? `${min} to ${max}`}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className="min-h-6 w-20 min-w-0 rounded-control border border-border bg-surface px-1 text-label"
    />
  );
}
