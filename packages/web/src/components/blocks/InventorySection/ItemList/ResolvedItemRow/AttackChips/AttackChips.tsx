/**
 * A weapon attack's two numbers as the chips a row draws, each opening the terms the
 * derived block computed it from: the damage chip opens the Attacks card's damage breakdown,
 * with the grip on the weapon's line and no override, which the inventory row does not save.
 */
import { derivedValue } from "@dnd/character";
import { Popover } from "../../../../../Popover.tsx";
import { AttackBreakdown } from "../../../../AttackBreakdown.tsx";
import { type Attack, damageText } from "../../../../attack.ts";
import { DerivedBreakdown } from "../../../../DerivedBreakdown.tsx";
import { signed } from "../../../../signed.ts";
import { AttackChip } from "./AttackChip.tsx";

export function AttackChips({ name, attack }: { name: string; attack: Attack }) {
  const bonus = signed(derivedValue(attack.attackBonus));
  const { damage, grip } = attack;
  return (
    <>
      <Popover
        trigger={<AttackChip label="Attack">d20 {bonus}</AttackChip>}
        triggerLabel={`${name} attack bonus ${bonus}`}
        label={`${name} attack bonus`}
      >
        <DerivedBreakdown
          name={`${name} attack bonus`}
          value={attack.attackBonus}
          format={signed}
        />
      </Popover>
      {damage && (
        <Popover
          trigger={<AttackChip label="Damage">{damageText(damage)}</AttackChip>}
          triggerLabel={`${name} damage ${damageText(damage)}`}
          label={`${name} damage`}
          wide
        >
          <AttackBreakdown
            name={name}
            attack={attack}
            overrideKey={undefined}
            part="damage"
            dice={{
              total: damage.dice,
              parts: [
                {
                  label: grip ? `Weapon, ${grip.held}` : "Weapon",
                  value: damage.type ? `${damage.dice} ${damage.type}` : damage.dice,
                },
              ],
            }}
          />
        </Popover>
      )}
    </>
  );
}
