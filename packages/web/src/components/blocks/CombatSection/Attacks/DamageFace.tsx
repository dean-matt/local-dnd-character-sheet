import { signed } from "../../signed.ts";

/** The damage button's face: the dice and flat bonus it rolls, then each type it deals. */
export function DamageFace({
  dice,
  bonus,
  types,
}: {
  dice: string;
  bonus: number;
  types: readonly string[];
}) {
  return (
    <>
      <span className="font-bold text-body">
        {dice}
        {bonus === 0 ? "" : signed(bonus)}
      </span>{" "}
      <span className="font-medium text-label">{types.join(" + ")}</span>
    </>
  );
}
