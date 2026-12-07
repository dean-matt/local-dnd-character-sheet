import type { SheetItem } from "@dnd/catalog";
import {
  type CharacterState,
  type ItemActivation,
  itemActivated,
  itemActivation,
  itemWorn,
} from "@dnd/character";
import type { InventoryEntry } from "../../../../lib/editInventoryEntry.ts";

type Resolved = Extract<SheetItem, { resolved: true }>;

/** The activation recorded for the item and why it cannot be used now, or null where it can. */
export function activationOf(item: Resolved): {
  activation: ItemActivation;
  blocked: string | null;
} | null {
  const activation = item.source
    ? itemActivation({ name: item.name, source: item.source })
    : undefined;
  if (!activation || !item.carried) return null;
  if (!itemWorn(activation, item)) {
    return {
      activation,
      blocked: `${item.name} must be worn${activation.attunes ? " and attuned" : ""}`,
    };
  }
  return { activation, blocked: null };
}

/**
 * The state after using `item`, and the entry after it: a consumed item loses one, and an entry
 * that counts charges is given the `id` they are kept under. Throws where the use cannot be paid.
 */
export function activated(
  item: Resolved,
  activation: ItemActivation,
  entries: readonly InventoryEntry[],
  entry: InventoryEntry,
) {
  const id = entry.id ?? crypto.randomUUID();
  const ids = new Set(entries.flatMap((each) => each.id ?? []));
  ids.add(id);
  if (!item.source) throw new RangeError(`${item.name} has no source`);
  const ref = { name: item.name, source: item.source };
  return {
    state: (latest: CharacterState) =>
      itemActivated(latest, ref, {
        id,
        ids,
        chargesMax: item.charges?.max ?? null,
        equipped: item.equipped,
        attuned: item.attuned,
      }),
    change: (at: InventoryEntry): InventoryEntry | null => {
      if (activation.consumes) return at.quantity > 1 ? { ...at, quantity: at.quantity - 1 } : null;
      return activation.charges !== undefined && !at.id ? { ...at, id } : at;
    },
  };
}
