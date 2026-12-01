import { HOMEBREW_SOURCE, type SheetFeature } from "@dnd/catalog";

/**
 * The source the derived block names a resolved feature by. A homebrew row's feature carries
 * no source, where the derived block names it `HB`.
 */
export const heldSource = (feature: Extract<SheetFeature, { resolved: true }>) =>
  feature.source ?? HOMEBREW_SOURCE;
