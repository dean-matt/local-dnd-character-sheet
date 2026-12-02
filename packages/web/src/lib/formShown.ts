import {
  type CharacterDefinition,
  type CharacterDerived,
  type FormComparison,
  polymorphedDerived,
  wildShapedDerived,
} from "@dnd/character";
import type { useHeldForm } from "../hooks/useHeldForm.ts";

/**
 * The derived block the sheet shows while `held` stands in: a Polymorph's or a Wild Shape's,
 * with each save and skill whose bonus Wild Shape compared, or the character's own.
 */
export function formShown(
  derived: CharacterDerived,
  held: ReturnType<typeof useHeldForm>,
  definition: Pick<CharacterDefinition, "edition" | "houseRules">,
): { shown: CharacterDerived; compared: ReadonlyMap<string, FormComparison> } {
  if (!held) return { shown: derived, compared: new Map() };
  if (held.kind === "polymorph") {
    return {
      shown: polymorphedDerived(derived, held.form, held.state, definition),
      compared: new Map(),
    };
  }
  const shaped = wildShapedDerived(derived, held.form, held.state);
  return { shown: shaped.derived, compared: shaped.compared };
}
