import { segment, segments } from "../../../../../lib/chipStyles.ts";
import { Popover } from "../../../../Popover.tsx";
import type { Attack, Grip } from "../../../attack.ts";

/**
 * The 1h/2h pill a versatile weapon draws. Two-handed opens a popover saying why in place
 * of pressing while a shield is equipped beside the weapon.
 */
export function GripToggle({
  name,
  grip,
  onChange,
  busy,
}: {
  name: string;
  grip: NonNullable<Attack["grip"]>;
  onChange: (grip: Grip) => void;
  busy: boolean;
}) {
  const option = (value: Grip, label: string, spoken: string) => (
    <button
      type="button"
      aria-label={`${label}, ${spoken}`}
      aria-pressed={grip.held === value}
      aria-disabled={busy || undefined}
      onClick={() => grip.held !== value && onChange(value)}
      className={segment(grip.held === value)}
    >
      {label}
    </button>
  );
  return (
    // biome-ignore lint/a11y/useSemanticElements: <fieldset> groups form fields; this groups two toggle buttons.
    <div role="group" aria-label={`${name} grip`} className={segments()}>
      {option("one-handed", "1h", "one-handed")}
      {grip.twoHandedBlocked ? (
        <Popover
          trigger={<span className={`${segment(false)} opacity-60`}>2h</span>}
          triggerLabel="2h, two-handed, unavailable"
          label="Two-handed"
        >
          Unavailable while this weapon and a shield are both equipped.
        </Popover>
      ) : (
        option("two-handed", "2h", "two-handed")
      )}
    </div>
  );
}
