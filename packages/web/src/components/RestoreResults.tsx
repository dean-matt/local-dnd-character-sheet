import { ResultInput } from "./ResultInput.tsx";

type Entry = { label: string; min: number; max: number };

/**
 * Where Display has rolling off, the field for the dice total of each roll a feature's use
 * makes, since the sheet cannot roll it.
 */
export function RestoreResults({
  name,
  entry: { entries, values, onChange },
}: {
  name: string;
  entry: {
    entries: readonly Entry[];
    values: readonly string[];
    onChange: (values: string[]) => void;
  };
}) {
  return entries.map(({ label, min, max }, index) => (
    <ResultInput
      // biome-ignore lint/suspicious/noArrayIndexKey: a feature's restores never reorder.
      key={index}
      label={`${name} ${label.toLowerCase()} result`}
      value={values[index] ?? ""}
      onChange={(value) =>
        onChange(entries.map((_, at) => (at === index ? value : (values[at] ?? ""))))
      }
      min={min}
      max={max}
    />
  ));
}
