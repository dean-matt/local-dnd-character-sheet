import type { ContentRef } from "./refs.ts";

/**
 * Whether `ref` is the 2024 Player's Handbook mastery property `name`, the one the sheet works
 * out. A property of that name from another source is a different rule, so it is only shown.
 */
export const isMastery = (ref: ContentRef, name: string) =>
  ref.name === name && ref.source === "XPHB";
