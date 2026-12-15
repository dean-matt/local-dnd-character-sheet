import { derivedValue, type formAttacks, type RollEffectEntry } from "@dnd/character";
import { parseTags, renderText } from "@dnd/tags";
import { useState } from "react";
import { useRollingFor } from "../../../../hooks/useRollingFor.ts";
import { rollTerms } from "../../../../lib/rollTerms.ts";
import { RollBonusButton } from "../../../RollBonusButton.tsx";
import { SplitRoll } from "../../../SplitRoll.tsx";
import { AbsentValue } from "../../AbsentValue.tsx";
import { AttackRoll } from "../../AttackRoll.tsx";
import { DamageBreakdown } from "../../DamageBreakdown.tsx";
import { DamageFace } from "../../DamageFace.tsx";
import { FormMark } from "../../FormMark.tsx";
import { RollBreakdown } from "../../RollBreakdown.tsx";
import { signed } from "../../signed.ts";
import { AttackRow } from "./AttackRow.tsx";

/**
 * A row per attack of the `form` a Polymorph or Wild Shape holds the character in, read off its
 * stat block, marked as the form's and offering no override. `effects` are what another creature put on the
 * character; its own features give the form none. A critical hit doubles the next damage roll's
 * dice. A hit that deals only flat damage offers no damage roll. The damage breakdown credits the
 * stat block's dice and bonus to the form.
 */
export function FormAttacks({
  form,
  attacks,
  effects,
}: {
  form: string;
  attacks: ReturnType<typeof formAttacks>;
  effects: readonly RollEffectEntry[];
}) {
  const [critical, setCritical] = useState<Record<number, boolean>>({});
  const rolling = useRollingFor() !== null;
  const crit = (index: number, on: boolean) => setCritical((now) => ({ ...now, [index]: on }));
  return attacks.map(({ name: printed, attackBonus, damage }, index) => {
    const name = renderText(parseTags(printed));
    const bonus = damage.reduce((sum, roll) => sum + roll.bonus, 0);
    const dice = damage.flatMap((roll) => (roll.dice ? [roll.dice] : [])).join("+");
    const damageText = damage
      .map(
        (roll) =>
          `${roll.dice ? `${roll.dice}${roll.bonus === 0 ? "" : signed(roll.bonus)}` : roll.bonus} ${roll.type}`,
      )
      .join(" plus ");
    return (
      <AttackRow
        // biome-ignore lint/suspicious/noArrayIndexKey: a stat block may print two actions of one name.
        key={index}
        name={name}
        options={rolling}
        afterDamage={!dice && damage.length > 0 && <span>{damageText}</span>}
        notes={dice && critical[index] && <p className="font-semibold text-label">Critical hit</p>}
        rollAttack={
          <span className="inline-flex flex-wrap items-center gap-1">
            <SplitRoll
              outlined={rolling}
              name={`${name} attack`}
              wide
              info={
                ((attackBonus.terms ?? []).length > 0 || effects.length > 0) && (
                  <RollBreakdown
                    columns={[
                      {
                        title: "Attack bonus",
                        name: `${name} attack bonus`,
                        value: attackBonus,
                        format: signed,
                      },
                    ]}
                    effects={effects}
                  />
                )
              }
            >
              <AttackRoll
                label={`${name} attack`}
                type="attack"
                origin={name}
                bonus={derivedValue(attackBonus)}
                terms={rollTerms(attackBonus)}
                effects={effects}
                critAt={20}
                onRolled={(hit) => crit(index, hit)}
              />
            </SplitRoll>
            <FormMark form={form} />
          </span>
        }
        rollDamage={
          dice ? (
            <SplitRoll
              outlined={rolling}
              name={`${name} damage`}
              wide
              info={
                <DamageBreakdown
                  name={name}
                  dice={{
                    total: dice,
                    parts: damage.flatMap((roll) =>
                      roll.dice ? [{ label: form, value: `${roll.dice} ${roll.type}` }] : [],
                    ),
                  }}
                  modifier={
                    bonus === 0
                      ? undefined
                      : {
                          computed: bonus,
                          manual: null,
                          terms: damage
                            .filter((roll) => roll.bonus !== 0)
                            .map((roll) => ({
                              // Several parts tell their bonuses apart by type.
                              label: damage.length > 1 ? `${form}, ${roll.type}` : form,
                              value: roll.bonus,
                            })),
                        }
                  }
                />
              }
            >
              <RollBonusButton
                label={`${name} damage`}
                type="damage"
                origin={name}
                dice={dice}
                bonus={bonus}
                critical={critical[index] ?? false}
                onRolled={() => crit(index, false)}
                face={<DamageFace dice={damageText} critical={critical[index] ?? false} />}
              />
            </SplitRoll>
          ) : (
            damage.length === 0 && <AbsentValue />
          )
        }
      />
    );
  });
}
