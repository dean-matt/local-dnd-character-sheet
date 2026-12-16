import type { CharacterDefinition } from "./definition.ts";
import type { CharacterState } from "./state.ts";

type HeldForms = Partial<Pick<CharacterState, "polymorph" | "wildShape">>;

/** The form holding the character, whose limbs keep it from donning or drawing gear, or null. */
export function formHolding(state: HeldForms): string | null {
  return state.polymorph?.name ?? state.wildShape?.name ?? null;
}

/**
 * The form an inventory `entry` merged into, or null while it stays in hand. Polymorph melds all
 * the character's gear; Wild Shape merges what is worn or wielded, taken here as every equipped
 * item, since the sheet offers no per-item choice to let one fall or stay worn.
 */
export function mergedInto(state: HeldForms, entry: { equipped: boolean }): string | null {
  if (state.polymorph) return state.polymorph.name;
  return entry.equipped ? formHolding(state) : null;
}

/**
 * `inventory` with each entry merged into the form `state` holds neither equipped nor attuned,
 * so nothing it grants applies until the form ends. The stored definition keeps both flags.
 */
export function withGearMerged(
  inventory: CharacterDefinition["inventory"],
  state: HeldForms,
): CharacterDefinition["inventory"] {
  if (!state.polymorph && !state.wildShape) return inventory;
  return inventory.map((entry) =>
    mergedInto(state, entry) ? { ...entry, equipped: false, attuned: false } : entry,
  );
}
