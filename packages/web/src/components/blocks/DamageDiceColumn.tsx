import { OptionsColumn } from "../OptionsColumn.tsx";
import { TermList } from "../TermList.tsx";

/** A damage roll's dice before a critical hit, all told, and each part with its source. */
type DamageDice = {
  total: string;
  parts: readonly { label: string; value: string }[];
};

/** The dice a damage roll throws before a critical hit, all told, then each part with its source. */
export function DamageDiceColumn({ dice }: { dice: DamageDice }) {
  return (
    <OptionsColumn
      title="Damage dice"
      figure={<span className="font-bold text-number">{dice.total}</span>}
    >
      <TermList terms={dice.parts} />
    </OptionsColumn>
  );
}
