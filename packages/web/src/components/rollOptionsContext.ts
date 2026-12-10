import { createContext } from "react";

/**
 * Where a roll on an attack row puts the options it offers: the attack section of the row's
 * options panel, absent while the panel is closed, and a count of the options on, by what
 * holds them. A roll outside an attack row sees none and keeps its options inline.
 */
export const RollOptionsSlot = createContext<{
  attack: HTMLElement | null;
  count: (id: string, on: number) => void;
} | null>(null);
