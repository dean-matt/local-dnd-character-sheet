import type { ComponentProps } from "react";
import { signed } from "./blocks/signed.ts";
import { ModeBadge } from "./ModeBadge.tsx";

/**
 * A roll button's face: the bonus with every die the roll adds, and its mode before or after it.
 * Where it rolls normally, an `offer` is the mode it would roll in once every conditional effect is on.
 */
export function RollFace({
  bonus,
  dice,
  badge,
  badgeSide = "end",
  offer = null,
}: {
  bonus: number;
  dice: string;
  badge: ComponentProps<typeof ModeBadge>["mode"] | null;
  badgeSide?: "start" | "end";
  offer?: ComponentProps<typeof ModeBadge>["mode"] | null;
}) {
  const mode = badge ? <ModeBadge mode={badge} /> : offer && <ModeBadge mode={offer} conditional />;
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
