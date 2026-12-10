import type { ComponentProps } from "react";
import { signed } from "./blocks/signed.ts";
import { ModeBadge } from "./ModeBadge.tsx";

/** A roll button's face: the bonus with every die the roll adds, and its mode before or after it. */
export function RollFace({
  bonus,
  dice,
  badge,
  badgeSide = "end",
}: {
  bonus: number;
  dice: string;
  badge: ComponentProps<typeof ModeBadge>["mode"] | null;
  badgeSide?: "start" | "end";
}) {
  const mode = badge && <ModeBadge mode={badge} />;
  return (
    <>
      {badgeSide === "start" && mode}
      <span className="font-bold text-body">
        {signed(bonus)}
        {dice}
      </span>
      {badgeSide === "end" && mode}
    </>
  );
}
