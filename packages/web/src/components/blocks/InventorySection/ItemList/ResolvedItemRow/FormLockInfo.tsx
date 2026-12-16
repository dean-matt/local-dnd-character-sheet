import { Info } from "lucide-react";
import { Popover } from "../../../../Popover.tsx";

/**
 * The one info button on an item's row while a form holds the character, saying why its equip and
 * attunement are disabled: the form the item `merged` into, else the `form` holding the character.
 * Nothing while neither holds it.
 */
export function FormLockInfo({
  name,
  merged,
  form,
}: {
  name: string;
  merged: string | null;
  form: string | null;
}) {
  if (!merged && !form) return null;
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
        label={merged ? `Merged into ${merged}` : `In ${form} form`}
        align="end"
      >
        {merged
          ? "Merged gear can't be equipped, stowed or attuned until the form ends."
          : `Gear can't be equipped or stowed while in ${form} form.`}
      </Popover>
    </span>
  );
}
