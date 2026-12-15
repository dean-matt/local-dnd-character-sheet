import { ModeBadge } from "../ModeBadge.tsx";
import { signed } from "./signed.ts";

/**
 * The damage button's face: the dice and flat bonus it rolls, what it deals, and a CRIT badge
 * while it rolls a critical hit.
 */
export function DamageFace({
  dice,
  bonus = 0,
  deals: dealt,
  untyped,
  critical,
}: {
  dice: string;
  bonus?: number;
  deals?: string;
  /** Leaves `deals` off. */
  untyped?: boolean | undefined;
  critical: boolean;
}) {
  const deals = untyped ? undefined : dealt;
  return (
    <>
      <span className="font-bold text-body">
        {dice}
        {bonus === 0 ? "" : signed(bonus)}
      </span>
      {deals && " "}
      {deals && <span className="font-medium text-label">{deals}</span>}
      {critical && <ModeBadge mode="critical" />}
    </>
  );
}
