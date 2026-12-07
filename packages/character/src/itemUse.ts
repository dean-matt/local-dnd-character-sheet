import { type ItemActivation, itemActivation } from "./itemActivations.ts";
import { featureUsesKey } from "./keys.ts";
import { effectRemoved, itemEffectStarted } from "./ongoingEffects.ts";
import type { ContentRef } from "./refs.ts";
import {
  type CharacterState,
  featureUsesSpent,
  itemChargesSpent,
  withFeatureUse,
  withItemChargesSpent,
} from "./state.ts";

/** An item activation's entry in the state's `featureUses`, shared by every copy of the item. */
export const itemUsesKey = (item: { name: string; source: string }): string =>
  featureUsesKey(["item", item.source], item.name);

/** Whether a worn item's effect is on: equipped, and attuned where the activation says it must be. */
export const itemWorn = (
  activation: Pick<ItemActivation, "worn" | "attunes">,
  entry: { equipped: boolean; attuned: boolean },
): boolean => !activation.worn || (entry.equipped && (entry.attuned || !activation.attunes));

/**
 * The state after using `item`: its effect running afresh, the charges it expends taken from
 * the entry `id` of `ids` (the entries the definition lists) with `max` charges, and a limited
 * use spent. Throws a RangeError where the item has no recorded activation, is not worn as
 * it must be, has too few charges left or no use.
 */
export function itemActivated(
  state: CharacterState,
  item: ContentRef,
  entry: {
    id: string;
    ids: ReadonlySet<string>;
    chargesMax: number | null;
    equipped: boolean;
    attuned: boolean;
  },
): CharacterState {
  const activation = itemActivation(item);
  if (!activation) throw new RangeError(`${item.name} records no effect on its user`);
  if (!itemWorn(activation, entry)) throw new RangeError(`${item.name} is not worn`);
  let spent = state;
  if (activation.charges !== undefined) {
    if (entry.chargesMax === null) throw new RangeError(`${item.name} counts no charges`);
    const used = itemChargesSpent(state, entry.id, entry.chargesMax) + activation.charges;
    if (used > entry.chargesMax) throw new RangeError(`${item.name} has too few charges left`);
    spent = withItemChargesSpent(spent, entry.ids, entry.id, used);
  }
  if (activation.uses) {
    const key = itemUsesKey(item);
    const used = featureUsesSpent(spent, key, activation.uses.count);
    if (used >= activation.uses.count) throw new RangeError(`${item.name} has no use left`);
    spent = withFeatureUse(spent, key, used + 1);
  }
  return itemEffectStarted(effectRemoved(spent, activation.name), activation.name, item);
}
