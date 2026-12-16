import type { SheetItem } from "@dnd/catalog";
import { Backpack, Hand, type LucideIcon, Shield, Shirt, Sword } from "lucide-react";
import { segment, segments } from "../../../../../lib/chipStyles.ts";
import { Popover } from "../../../../Popover.tsx";

type ResolvedItem = Extract<SheetItem, { resolved: true }>;

function equippedIcon(item: ResolvedItem): LucideIcon {
  if (item.weapon) return Sword;
  if (item.armor) return item.armor.category === "shield" ? Shield : Shirt;
  return Hand;
}

/**
 * Stowed and equipped side by side, a backpack and the item's type icon, the current one filled.
 * `requires` names the proficiency a stowed item lacks where the table refuses the equip: the
 * equipped part greys out and opens a popover naming it in place of equipping. While a form holds
 * the character, which cannot don or draw gear, the toggle is `locked`: both parts disabled and
 * gray, keeping their state.
 */
export function EquipToggle({
  item,
  requires,
  locked,
  onChange,
  busy,
}: {
  item: ResolvedItem;
  requires?: string;
  locked: boolean;
  onChange: (equipped: boolean) => void;
  busy: boolean;
}) {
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
      {requires && !item.equipped && !locked ? (
        // No font size, so the popover's inline box adds no line-height strut that lifts the
        // part off the track's centre line.
        <span className="flex text-[0px]">
          <Popover
            trigger={
              <span className={`${segment(false)} block opacity-60`}>
                <Equipped aria-hidden="true" size={12} className="block" />
              </span>
            }
            triggerLabel={`Equipped, ${item.name}, unavailable`}
            label="Can't equip"
          >
            Requires {requires} proficiency.
          </Popover>
        </span>
      ) : (
        part(true, "Equipped", Equipped)
      )}
    </div>
  );
}
