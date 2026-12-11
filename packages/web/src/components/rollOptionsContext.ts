import { createContext, type ReactNode } from "react";

/**
 * Where a roll on a row with a Roll options popover puts the options it offers: the popover's
 * slot, absent while the popover is closed, and a count of the options on, by what holds them.
 * A roll outside such a row sees none and keeps its options inline.
 */
export const RollOptionsSlot = createContext<{
  panel: HTMLElement | null;
  count: (id: string, on: number) => void;
} | null>(null);

/**
 * What a row adds to the column its roll's options fill: the column's title, rows of its own, and
 * how many of those are on. Absent, the column is titled Adds and holds only the roll's options.
 */
export const RollOptionsAdds = createContext<{
  title: string;
  rows: ReactNode;
  on: number;
} | null>(null);
