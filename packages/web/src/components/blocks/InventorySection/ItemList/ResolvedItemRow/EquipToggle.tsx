import type { SheetItem } from "@dnd/catalog";
import { Backpack, Hand, type LucideIcon, Shield, Shirt, Sword } from "lucide-react";
import { segment, segments } from "../../../../../lib/chipStyles.ts";
import { Tooltip } from "../../../../Tooltip.tsx";

type ResolvedItem = Extract<SheetItem, { resolved: true }>;

function equippedIcon(item: ResolvedItem): LucideIcon {
  if (item.weapon) return Sword;
  if (item.armor) return item.armor.category === "shield" ? Shield : Shirt;
  return Hand;
}

/** Why the toggle is locked, or `undefined` while nothing locks it. */
function lockReason(form: string | null, merged: string | null, requires?: string) {
  if (merged)
    return `Gear merged into ${merged} form can't be equipped or stowed until the form ends.`;
  if (form) return `Gear can't be equipped or stowed while in ${form} form.`;
  return requires ? `Requires ${requires} proficiency.` : undefined;
}

/**
 * Stowed and equipped side by side, a backpack and the item's type icon, the current one filled.
 * The `form` holding the character (which the item may have `merged` into), or the proficiency
 * the table `requires` before a stowed item equips, locks it: both parts fill gray and refuse a
 * press, keeping their state. A locked part stays focusable, its description the reason, which
 * shows below it on hover, focus or a tap.
 */
export function EquipToggle({
  item,
  form,
  merged,
  requires,
  onChange,
  busy,
}: {
  item: ResolvedItem;
  form: string | null;
  merged: string | null;
  requires?: string;
  onChange: (equipped: boolean) => void;
  busy: boolean;
}) {
  const reason = lockReason(form, merged, requires);
  const locked = reason !== undefined;
  const Equipped = equippedIcon(item);
  const part = (
    equipped: boolean,
    label: string,
    Icon: LucideIcon,
    describedBy: string | undefined,
  ) => {
    const pressed = item.equipped === equipped;
    return (
      <button
        type="button"
        aria-label={`${label}, ${item.name}`}
        aria-pressed={pressed}
        aria-disabled={locked || busy || undefined}
        aria-describedby={describedBy}
        onClick={() => !locked && !pressed && onChange(equipped)}
        className={segment(pressed, locked)}
      >
        <Icon aria-hidden="true" size={12} className="block" />
      </button>
    );
  };
  return (
    <Tooltip tip={reason} className="flex">
      {(describedBy) => (
        // biome-ignore lint/a11y/useSemanticElements: <fieldset> groups form fields; this groups two toggle buttons.
        <span role="group" aria-label={`${item.name} equip`} className={segments(locked)}>
          {part(false, "Stowed", Backpack, describedBy)}
          {part(true, "Equipped", Equipped, describedBy)}
        </span>
      )}
    </Tooltip>
  );
}
