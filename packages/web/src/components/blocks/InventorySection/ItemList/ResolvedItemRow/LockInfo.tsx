import { Info } from "lucide-react";
import { Popover } from "../../../../Popover.tsx";

/**
 * The one info button on an item's row saying why its equip, and its attunement where it merged,
 * are disabled: the form the item `merged` into, else the `form` holding the character, else the
 * proficiency the table `requires` before a stowed item equips. Nothing while none holds it.
 */
export function LockInfo({
  name,
  merged,
  form,
  requires,
}: {
  name: string;
  merged: string | null;
  form: string | null;
  requires?: string;
}) {
  if (!merged && !form && !requires) return null;
  const label = merged ? `Merged into ${merged}` : form ? `In ${form} form` : "Can't equip";
  const reason = merged
    ? "Merged gear can't be equipped, stowed or attuned until the form ends."
    : form
      ? `Gear can't be equipped or stowed while in ${form} form.`
      : `Requires ${requires} proficiency.`;
  return (
    // No font size, so the popover's inline box adds no line-height strut that lifts the icon off
    // the controls' centre line.
    <span className="flex text-[0px]">
      <Popover
        trigger={
          // Padded to a 24px target: an icon alone has no inline-text exemption.
          <span className="block p-[5px]">
            <Info aria-hidden="true" size={14} className="block text-muted" />
          </span>
        }
        triggerLabel={`Why ${name} is locked`}
        label={label}
        align="end"
      >
        {reason}
      </Popover>
    </span>
  );
}
