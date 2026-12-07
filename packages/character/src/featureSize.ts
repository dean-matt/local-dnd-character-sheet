/** The size category held features raise or lower, read from their recorded `size` mechanics. */

import type { Term } from "@dnd/rules";
import { SIZES, type Size } from "@dnd/rules";
import type { TermReference } from "./derivedField.ts";
import { mechanicsOfKind } from "./featureMechanics.ts";
import { type HoldsFeatures, heldFeatures } from "./heldFeatures.ts";

/**
 * `base` moved by each held feature's step, never past the smallest or largest size, with a
 * term per feature that moved it, valued at the steps taken.
 */
export function sizeWithFeatures(
  base: Size,
  definition: HoldsFeatures,
): { size: Size; terms: Term<TermReference>[] } {
  let index = SIZES.indexOf(base);
  const terms: Term<TermReference>[] = [];
  for (const { ref, entry } of heldFeatures(definition))
    for (const { change } of mechanicsOfKind(entry, "size")) {
      const moved = Math.min(SIZES.length - 1, Math.max(0, index + change));
      if (moved === index) continue;
      terms.push({ label: ref.name, value: moved - index, reference: ref });
      index = moved;
    }
  return { size: SIZES[index] ?? base, terms };
}
