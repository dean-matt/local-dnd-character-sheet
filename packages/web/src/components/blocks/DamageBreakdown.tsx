import type { Derived } from "@dnd/character";
import type { ComponentProps } from "react";
import { DamageDiceColumn } from "./DamageDiceColumn.tsx";
import { RollBreakdown } from "./RollBreakdown.tsx";
import { signed } from "./signed.ts";

/**
 * What a Damage button's info button opens, as a `RollBreakdown`: a column for any `dice` the
 * roll throws before a critical hit, each part with where it comes from, then one for the
 * `modifier` where there is one. `overrideKey` is the modifier's path; without one it offers no
 * override.
 */
export function DamageBreakdown({
  name,
  dice,
  modifier,
  overrideKey,
}: {
  name: string;
  dice?: ComponentProps<typeof DamageDiceColumn>["dice"];
  modifier?: Derived<number> | undefined;
  overrideKey?: string | undefined;
}) {
  return (
    <RollBreakdown
      lead={dice && <DamageDiceColumn dice={dice} />}
      columns={
        modifier
          ? [
              {
                title: "Damage modifier",
                name: `${name} damage modifier`,
                value: modifier,
                format: signed,
                ...(overrideKey && { overrideKey }),
              },
            ]
          : []
      }
      effects={[]}
    />
  );
}
