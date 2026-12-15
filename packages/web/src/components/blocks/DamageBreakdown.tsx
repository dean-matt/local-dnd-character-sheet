import type { Derived } from "@dnd/character";
import { OptionsColumn } from "../OptionsColumn.tsx";
import { TermList } from "../TermList.tsx";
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
  dice?: { total: string; parts: readonly { label: string; value: string }[] };
  modifier?: Derived<number> | undefined;
  overrideKey?: string | undefined;
}) {
  return (
    <RollBreakdown
      lead={
        dice && (
          <OptionsColumn
            title="Damage dice"
            figure={<span className="font-bold text-number">{dice.total}</span>}
          >
            <TermList terms={dice.parts} />
          </OptionsColumn>
        )
      }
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
