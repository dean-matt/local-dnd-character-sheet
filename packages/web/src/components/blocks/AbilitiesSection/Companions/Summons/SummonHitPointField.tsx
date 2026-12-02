import { InputField } from "../../../../InputField.tsx";

/** The hit point maximum, typed over the stat block's; `unprinted` where it prints none to start from. */
export function SummonHitPointField({
  text,
  invalid,
  unprinted,
  onChange,
}: {
  text: string;
  invalid: boolean;
  unprinted: boolean;
  onChange: (text: string) => void;
}) {
  return (
    <InputField
      label="Hit point maximum"
      type="number"
      inputMode="numeric"
      min={1}
      step={1}
      value={text}
      error={invalid ? "A whole number, 1 or more." : undefined}
      status={unprinted ? "The stat block prints no single figure; enter it." : undefined}
      onChange={(event) => onChange(event.target.value)}
      className="w-24"
    />
  );
}
