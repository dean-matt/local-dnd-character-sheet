import { type ReactNode, useContext } from "react";
import { useRollOptionsSlot } from "../../../../hooks/useRollOptionsSlot.ts";
import { OptionsColumn } from "../../../OptionsColumn.tsx";
import { OptionsGrid } from "../../../OptionsGrid.tsx";
import { RollOptionsButton } from "../../../RollOptionsButton.tsx";
import { RollOptionsAdds, RollOptionsSlot } from "../../../rollOptionsContext.ts";
import { AttacksLocked } from "./attacksLocked.ts";

const CELL = "px-0.5 py-1.5 text-left align-top";

/**
 * One attack on the card: its name and notes, the button that rolls to hit, the one that rolls
 * damage, and a Roll options button that opens a popover. Its attack section takes the options
 * the attack roll offers, through {@link RollOptionsSlot}, then `attackOptions`; its damage section
 * takes `damageOptions`. The row counts the options on, `attackTaken` and `damageTaken` of them held by the caller.
 * `heading` stands in for `name` in the name cell, where the name is more than text. It truncates
 * itself, since a truncating wrapper's `nowrap` would reach a modal it opens.
 */
export function AttackRow({
  name,
  heading,
  notes,
  rollAttack,
  rollDamage,
  afterDamage,
  options,
  attackOptions,
  damageOptions,
  attackTaken = 0,
  damageTaken = 0,
}: {
  name: string;
  heading?: ReactNode;
  notes?: ReactNode;
  /** The to-hit button, or the number or save it shows where nothing rolls. */
  rollAttack: ReactNode;
  rollDamage: ReactNode;
  afterDamage?: ReactNode;
  /** Whether the row offers a roll option, which its attack roll does by its mode. */
  options: boolean;
  attackOptions?: ReactNode;
  damageOptions?: ReactNode;
  /** How many of `attackOptions` are on. */
  attackTaken?: number;
  /** How many of `damageOptions` are on. */
  damageTaken?: number;
}) {
  const locked = useContext(AttacksLocked);
  const { setSlot, provided, on } = useRollOptionsSlot(attackTaken + damageTaken);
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
    <RollOptionsSlot.Provider value={provided}>
      <RollOptionsAdds.Provider
        value={{ title: "To hit", rows: attackOptions, on: on - damageTaken }}
      >
        <tbody className={`border-border border-t ${locked ? "opacity-50" : ""}`}>
          <tr>
            <th scope="row" className={`${CELL} font-normal`}>
              <div className="flex min-h-7 items-center">
                {heading ?? <span className="truncate">{name}</span>}
              </div>
              {lock(notes)}
            </th>
            <td className={CELL}>
              <span className="flex min-h-7 flex-wrap items-center gap-1">{lock(rollAttack)}</span>
            </td>
            <td className={CELL}>
              <span className="flex min-h-7 flex-wrap items-center gap-1">
                {lock(rollDamage)}
                {afterDamage}
              </span>
            </td>
            <td className={`${CELL} px-0`}>
              <span className="flex min-h-7 items-center justify-end gap-1">
                {options &&
                  lock(
                    <RollOptionsButton name={name} on={on} size="size-6.5">
                      <OptionsGrid columns={3}>
                        <div ref={setSlot} className="contents" />
                        <OptionsColumn title="Damage" on={damageTaken}>
                          {damageOptions ?? (
                            <p className="text-label text-muted">Nothing adds to this damage.</p>
                          )}
                        </OptionsColumn>
                      </OptionsGrid>
                    </RollOptionsButton>,
                  )}
              </span>
            </td>
          </tr>
        </tbody>
      </RollOptionsAdds.Provider>
    </RollOptionsSlot.Provider>
  );
}
