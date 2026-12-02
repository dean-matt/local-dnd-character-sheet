import type { RollEffectEntry } from "@dnd/character";
import { type ReactNode, useContext } from "react";
import { RollEffectChip } from "../../RollEffectChip.tsx";
import { AttacksLocked } from "./attacksLocked.ts";

const CELL = "px-0.5 py-1.5 text-left align-top";

export function AttackRow({
  name,
  bonus,
  damage,
  effects,
  notes,
  rollAttack,
  rollDamage,
}: {
  name: string;
  bonus: ReactNode;
  damage: ReactNode;
  effects: readonly RollEffectEntry[];
  notes?: ReactNode;
  rollAttack: ReactNode;
  rollDamage?: ReactNode;
}) {
  const locked = useContext(AttacksLocked);
  // A disabled fieldset disables every control inside it, however deep.
  const lock = (cell: ReactNode) =>
    locked ? (
      <fieldset disabled className="contents">
        {cell}
      </fieldset>
    ) : (
      cell
    );
  return (
    <tr className={`border-border border-t ${locked ? "opacity-50" : ""}`}>
      <th scope="row" className={`${CELL} font-normal`}>
        <div className="truncate">{name}</div>
        {lock(notes)}
      </th>
      <td className={`${CELL} font-semibold`}>
        <span className="flex items-center gap-1">
          {bonus}
          <RollEffectChip roll={name} effects={effects} />
        </span>
      </td>
      <td className={`${CELL} text-muted`}>{lock(damage)}</td>
      <td className={`${CELL} px-0`}>{lock(rollAttack)}</td>
      <td className={`${CELL} px-0`}>{lock(rollDamage)}</td>
    </tr>
  );
}
