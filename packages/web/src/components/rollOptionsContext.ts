import { createContext } from "react";

/**
 * Where a roll on a row with a Roll options panel puts the options it offers: the panel's
 * slot, absent while the panel is closed, and a count of the options on, by what holds them.
 * A roll outside such a row sees none and keeps its options inline.
 */
export const RollOptionsSlot = createContext<{
  panel: HTMLElement | null;
  count: (id: string, on: number) => void;
} | null>(null);
