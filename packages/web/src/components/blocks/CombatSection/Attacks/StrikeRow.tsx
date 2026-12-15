import type { ReactNode } from "react";
import { SplitRoll } from "../../../SplitRoll.tsx";
import { AbsentValue } from "../../AbsentValue.tsx";
import { AttackBreakdown } from "../../AttackBreakdown.tsx";
import type { StrikeParts } from "../../useStrikes.tsx";
import { AttackRow } from "./AttackRow.tsx";

/** A weapon-shaped strike as a row of the Attacks card: its attack and damage each a split roll. */
export function StrikeRow({
  outlined,
  parts: { name, notes, attackTaken, damageTaken, breakdown, attackRoll, damageRoll, ...rest },
}: {
  outlined: boolean;
  parts: StrikeParts;
}): ReactNode {
  const info = (part: "attack" | "damage") => (
    <AttackBreakdown
      name={name}
      attack={breakdown.attack}
      overrideKey={breakdown.overrideKey}
      part={part}
      effects={breakdown.effects}
      {...(breakdown.dice && { dice: breakdown.dice })}
    />
  );
  return (
    <AttackRow
      name={name}
      notes={notes}
      options={outlined}
      attackTaken={attackTaken}
      damageTaken={damageTaken}
      rollAttack={
        <SplitRoll outlined={outlined} name={`${name} attack`} wide info={info("attack")}>
          {attackRoll}
        </SplitRoll>
      }
      rollDamage={
        damageRoll ? (
          <SplitRoll outlined={outlined} name={`${name} damage`} wide info={info("damage")}>
            {damageRoll}
          </SplitRoll>
        ) : (
          <AbsentValue />
        )
      }
      {...rest}
    />
  );
}
