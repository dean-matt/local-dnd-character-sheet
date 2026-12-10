import type { ComponentProps } from "react";
import { signed } from "./blocks/signed.ts";
import { ModeBadge } from "./ModeBadge.tsx";

/** The to-hit button's face: the bonus with every die the roll adds, and its mode. */
export function RollFace({
  bonus,
  dice,
  badge,
}: {
  bonus: number;
  dice: string;
  badge: ComponentProps<typeof ModeBadge>["mode"] | null;
}) {
  return (
    <>
      <span className="font-bold text-body">
        {signed(bonus)}
        {dice}
      </span>
      {badge && <ModeBadge mode={badge} />}
    </>
  );
}
