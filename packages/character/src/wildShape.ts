import { beastShapeLimits, type Edition, wildShapeForms } from "@dnd/rules";
import { type HoldsFeatures, heldFeatures } from "./heldFeatures.ts";
import { refKey } from "./keys.ts";
import type { ContentRef } from "./refs.ts";

/** The feature whose use takes a beast's shape, in the edition `source` prints. */
const WILD_SHAPE: ContentRef = { name: "Wild Shape", source: "PHB" };

const WILD_SHAPE_2024: ContentRef = { name: "Wild Shape", source: "XPHB" };

/** Whether `feature` is the Wild Shape of either edition. */
export const isWildShape = (feature: ContentRef) =>
  [WILD_SHAPE, WILD_SHAPE_2024].some((ref) => refKey(ref) === refKey(feature));

/**
 * The beasts the held Wild Shape allows at the druid's level, raised by Circle Forms; null where
 * none is held. A 2024 Wild Shape also states how many forms the druid knows and the temporary
 * hit points a shape grants.
 */
export function wildShapeLimits(
  definition: HoldsFeatures,
): ReturnType<typeof beastShapeLimits | typeof wildShapeForms> {
  const held = heldFeatures(definition);
  const wildShape = held.find(({ ref, origin }) => origin === "class" && isWildShape(ref));
  if (!wildShape) return null;
  const circleForms = held.some(
    ({ ref, origin }) =>
      origin === "subclass" && ref.name === "Circle Forms" && ref.source === wildShape.ref.source,
  );
  if (wildShape.ref.source !== "XPHB") return beastShapeLimits(wildShape.levels, circleForms);
  return wildShapeForms(wildShape.levels, circleForms);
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
