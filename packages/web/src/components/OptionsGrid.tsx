import type { ReactNode } from "react";
import { COLUMNS } from "../lib/breakdownStyles.ts";

/** Wide enough for its columns, and no wider than the window. */
const WIDTH = {
  2: "w-[min(26rem,calc(100vw-2rem))]",
  3: "w-[min(36rem,calc(100vw-2rem))]",
} as const;

/** What a Roll options popover opens, which a roll's controls fill with columns. Open it with `wide`. */
export function OptionsGrid({
  columns,
  children,
}: {
  columns: keyof typeof WIDTH;
  children: ReactNode;
}) {
  return (
    <div className={WIDTH[columns]}>
      <div className={COLUMNS}>{children}</div>
    </div>
  );
}
