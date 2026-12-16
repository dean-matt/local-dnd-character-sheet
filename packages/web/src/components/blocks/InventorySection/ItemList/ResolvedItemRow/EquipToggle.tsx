import type { SheetItem } from "@dnd/catalog";
import { Backpack, Hand, type LucideIcon, Shield, Shirt, Sword } from "lucide-react";
import { segment, segments } from "../../../../../lib/chipStyles.ts";

type ResolvedItem = Extract<SheetItem, { resolved: true }>;

function equippedIcon(item: ResolvedItem): LucideIcon {
  if (item.weapon) return Sword;
  if (item.armor) return item.armor.category === "shield" ? Shield : Shirt;
  return Hand;
}

/**
 * Stowed and equipped side by side, a backpack and the item's type icon, the current one filled.
 * The `form` holding the character, or the proficiency the table `requires` before a stowed item
 * equips, locks it: both parts disabled, the current one filled gray, its state kept.
 */
export function EquipToggle({
  item,
  form,
  requires,
  onChange,
  busy,
}: {
  item: ResolvedItem;
  form: string | null;
  requires?: string;
  onChange: (equipped: boolean) => void;
  busy: boolean;
}) {
  const locked = (form ?? requires) !== undefined;
  const Equipped = equippedIcon(item);
  const part = (equipped: boolean, label: string, Icon: LucideIcon) => {
    const pressed = item.equipped === equipped;
    return (
      <button
        type="button"
        aria-label={`${label}, ${item.name}`}
        aria-pressed={pressed}
        aria-disabled={(!locked && busy) || undefined}
        disabled={locked}
        onClick={() => !pressed && onChange(equipped)}
        className={segment(pressed, locked)}
      >
        <Icon aria-hidden="true" size={12} className="block" />
      </button>
    );
  };
  return (
    // biome-ignore lint/a11y/useSemanticElements: <fieldset> groups form fields; this groups two toggle buttons.
    <div role="group" aria-label={`${item.name} equip`} className={segments(locked)}>
      {part(false, "Stowed", Backpack)}
      {part(true, "Equipped", Equipped)}
    </div>
  );
}
