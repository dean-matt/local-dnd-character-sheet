import type { ReactNode } from "react";
import { COLUMN, HEADER, TITLE } from "../lib/breakdownStyles.ts";

/**
 * A popover column headed as a breakdown's is: the title, then a figure. A Roll options popover
 * fills it with options and leaves `figure` out, so it counts how many of them are on.
 */
export function OptionsColumn({
  title,
  on = 0,
  figure,
  children,
}: {
  title: ReactNode;
  on?: number;
  figure?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className={COLUMN}>
      <h4 className={HEADER}>
        <span className={TITLE}>{title}</span>
        {figure ?? (
          <span className={`font-semibold ${on > 0 ? "text-accent-text" : "text-muted"}`}>
            {on > 0 ? `${on} on` : "None on"}
          </span>
        )}
      </h4>
      <div className="flex flex-col gap-2">{children}</div>
    </section>
  );
}
