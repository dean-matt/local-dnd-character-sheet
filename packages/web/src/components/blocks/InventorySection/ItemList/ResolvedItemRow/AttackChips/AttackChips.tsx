/**
 * A weapon attack's two numbers as the chips a row draws, each opening the terms the
 * derived block computed it from in the Attacks card's breakdown, with no override, which the
 * inventory row does not save: the attack chip with the roll's `effects` as a Roll mode column,
 * the damage chip with the grip on the weapon's line.
 */
import { derivedValue, type RollEffectEntry } from "@dnd/character";
import { Popover } from "../../../../../Popover.tsx";
import { AttackBreakdown } from "../../../../AttackBreakdown.tsx";
import { type Attack, damageText, dealt } from "../../../../attack.ts";
import { signed } from "../../../../signed.ts";
import { AttackChip } from "./AttackChip.tsx";

export function AttackChips({
  name,
  attack,
  effects,
}: {
  name: string;
  attack: Attack;
  effects: readonly RollEffectEntry[];
}) {
  const bonus = signed(derivedValue(attack.attackBonus));
  const { damage, grip } = attack;
  return (
    <>
      <Popover
        trigger={<AttackChip label="Attack">d20 {bonus}</AttackChip>}
        triggerLabel={`${name} attack bonus ${bonus}`}
        label={`${name} attack`}
        wide
      >
        <AttackBreakdown
          name={name}
          attack={attack}
          overrideKey={undefined}
          part="attack"
          effects={effects}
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
                  value: dealt(damage.dice, damage.type),
                },
              ],
            }}
          />
        </Popover>
      )}
    </>
  );
}
