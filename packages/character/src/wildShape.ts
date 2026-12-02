import { type BeastShapeLimits, beastShapeLimits, type Edition } from "@dnd/rules";
import { type HoldsFeatures, heldFeatures } from "./heldFeatures.ts";
import { refKey } from "./keys.ts";
import type { ContentRef } from "./refs.ts";

/** The 2014 feature whose use takes a beast's shape; the 2024 one is recorded apart. */
export const WILD_SHAPE: ContentRef = { name: "Wild Shape", source: "PHB" };

const CIRCLE_FORMS: ContentRef = { name: "Circle Forms", source: "PHB" };

/** The beasts the held 2014 Wild Shape allows at the druid's level, raised by Circle Forms; null where none is held. */
export function wildShapeLimits(definition: HoldsFeatures): BeastShapeLimits | null {
  const held = heldFeatures(definition);
  const wildShape = held.find(
    ({ ref, origin }) => origin === "class" && refKey(ref) === refKey(WILD_SHAPE),
  );
  if (!wildShape) return null;
  const circleForms = held.some(
    ({ ref, origin }) => origin === "subclass" && refKey(ref) === refKey(CIRCLE_FORMS),
  );
  return beastShapeLimits(wildShape.levels, circleForms);
}

/**
 * The edition of the Beast Spells the druid holds, which sets the spells a Wild Shape leaves
 * castable; null where none is held.
 */
export function beastSpells(definition: HoldsFeatures): Edition | null {
  const held = heldFeatures(definition).find(
    ({ ref, origin }) => origin === "class" && ref.name === "Beast Spells",
  );
  if (!held) return null;
  return held.ref.source === "XPHB" ? "one" : "classic";
}
