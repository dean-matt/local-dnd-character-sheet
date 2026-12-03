import type { SearchHit } from "@dnd/catalog";
import { type ContentRef, refKey } from "@dnd/character";

/** Why a search hit cannot be mastered beside `chosen`, `undefined` where it can. */
export function masteryRefusal(chosen: readonly ContentRef[]) {
  const taken = new Set(chosen.map(refKey));
  return (hit: SearchHit) => {
    if ("id" in hit || !hit.item?.mastery) return "Not a base weapon with a mastery property";
    return taken.has(refKey(hit)) ? "Already chosen" : undefined;
  };
}
