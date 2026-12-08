import type { SheetItem } from "@dnd/catalog";
import {
  type CharacterDefinition,
  type CharacterDerived,
  type CharacterState,
  type ItemActivation,
  itemActivated,
  itemActivation,
  itemWorn,
} from "@dnd/character";
import type { InventoryEntry } from "../../../../lib/editInventoryEntry.ts";
import { drunk } from "./drinkItem.ts";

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
function activated(
  item: Resolved,
  activation: ItemActivation,
  entries: readonly InventoryEntry[],
  entry: InventoryEntry,
  spendsItem: boolean,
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
      const kept = activation.charges !== undefined && !at.id ? { ...at, id } : at;
      if (!activation.consumes && !spendsItem) return kept;
      return kept.quantity > 1 ? { ...kept, quantity: kept.quantity - 1 } : null;
    },
  };
}

/**
 * Everything Activate does to `item`: its recorded activation, if any, and the healing or temporary
 * hit points it records, if any, with what is said once it lands. An item that only heals is
 * used up as a drink is. `typed` is the dice total the player typed in place of rolling the
 * amount. Throws where the use cannot be paid.
 */
export function used(
  item: Resolved,
  found: ReturnType<typeof activationOf>,
  entries: readonly InventoryEntry[],
  entry: InventoryEntry,
  definition: CharacterDefinition,
  derived: CharacterDerived | undefined,
  typed?: number,
) {
  const drank = item.effect && derived && drunk(item.name, item.effect, definition, derived, typed);
  const started = found && activated(item, found.activation, entries, entry, Boolean(drank));
  const left = entry.quantity - 1;
  const remaining = left > 0 ? `${left} left` : "none left";
  return {
    roll: drank ? drank.roll : undefined,
    change:
      started?.change ??
      ((at: InventoryEntry) => (at.quantity > 1 ? { ...at, quantity: at.quantity - 1 } : null)),
    state: (latest: CharacterState) => {
      const running = started ? started.state(latest) : latest;
      if (drank) {
        const landed = drank.after(running);
        return { state: landed.state, said: `${landed.said}, ${remaining}` };
      }
      return {
        state: running,
        said: `Activated ${item.name}, ${found?.activation.name} running on you`,
      };
    },
  };
}
