import type { SheetItem } from "@dnd/catalog";
import { Backpack, Hand, type LucideIcon, Shield, Shirt, Sword } from "lucide-react";
import { Popover } from "../../../../Popover.tsx";
import { MergedLock } from "./MergedLock.tsx";

type ResolvedItem = Extract<SheetItem, { resolved: true }>;

function equippedIcon(item: ResolvedItem): LucideIcon {
  if (item.weapon) return Sword;
  if (item.armor) return item.armor.category === "shield" ? Shield : Shirt;
  return Hand;
}

const BOX = "relative flex size-4.5 shrink-0 items-center justify-center rounded-chip border";

/**
 * A backpack while the item is stowed, its type's icon on accent red while equipped.
 * `requires` names the proficiency a stowed item lacks where the table refuses the equip:
 * the backpack greys out and opens a popover naming it in place of equipping. Gear `merged` into
 * a form keeps its icon, dimmed, behind a lock naming that form. Any other item greys out while a
 * `form` holds the character, since a form cannot don or draw gear, and opens a popover naming it.
 */
export function EquipToggle({
  item,
  requires,
  merged,
  form,
  onChange,
  busy,
}: {
  item: ResolvedItem;
  requires?: string;
  merged?: string | null;
  form?: string | null;
  onChange: (equipped: boolean) => void;
  busy: boolean;
}) {
  const Icon = item.equipped ? equippedIcon(item) : Backpack;
  const look = item.equipped
    ? "border-accent bg-accent text-white"
    : "border-border bg-surface text-muted";
  if (merged) {
    return (
      <MergedLock label={`${item.equipped ? "Equipped" : "Stowed"}, ${item.name}`} form={merged}>
        <span className={`${BOX} ${look}`}>
          <Icon aria-hidden="true" size={12} />
        </span>
      </MergedLock>
    );
  }
  if (form) {
    return (
      <Popover
        trigger={
          <span className={`${BOX} ${look} cursor-not-allowed opacity-60`}>
            <Icon aria-hidden="true" size={12} />
          </span>
        }
        triggerLabel={`${item.equipped ? "Equipped" : "Stowed"}, ${item.name}, unavailable`}
        label={`In ${form} form`}
      >
        Gear can't be equipped or stowed while in {form} form.
      </Popover>
    );
  }
  if (requires && !item.equipped) {
    return (
      <Popover
        trigger={
          <span
            className={`${BOX} cursor-not-allowed border-border bg-surface text-muted opacity-60`}
          >
            <Backpack aria-hidden="true" size={12} />
          </span>
        }
        triggerLabel={`Equip ${item.name}, unavailable`}
        label="Can't equip"
      >
        Requires {requires} proficiency.
      </Popover>
    );
  }
  return (
    <button
      type="button"
      aria-label={`Equipped, ${item.name}`}
      aria-pressed={item.equipped}
      aria-disabled={busy || undefined}
      title={item.equipped ? "Equipped, click to stow" : "Stowed, click to equip"}
      onClick={() => onChange(!item.equipped)}
      className={`${BOX} before:absolute before:-inset-1 ${look}`}
    >
      <Icon aria-hidden="true" size={12} />
    </button>
  );
}
