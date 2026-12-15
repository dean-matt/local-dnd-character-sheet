import type { ReactNode } from "react";
import { BREAKDOWN_WIDTH } from "../../lib/breakdownStyles.ts";
import { OptionsColumn } from "../OptionsColumn.tsx";

/** A one-column popover body: the title in the breakdown header style, an optional figure, then the note. Open the popover with `wide`. */
export function NoteColumn({
  title,
  figure,
  children,
}: {
  title: string;
  figure?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={BREAKDOWN_WIDTH[1]}>
      <OptionsColumn title={title} figure={figure ?? null}>
        {children}
      </OptionsColumn>
    </div>
  );
}
