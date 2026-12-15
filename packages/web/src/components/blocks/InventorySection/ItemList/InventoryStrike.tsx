import { type CharacterDerived, type CharacterRecord, overrideKey } from "@dnd/character";
import type { ReactNode } from "react";
import { useCharacterState } from "../../../../hooks/useCharacterState.ts";
import { Announcer } from "../../../Announcer.tsx";
import { SplitRoll } from "../../../SplitRoll.tsx";
import { AttackBreakdown } from "../../AttackBreakdown.tsx";
import type { Attack } from "../../attack.ts";
import { StrikeOptions } from "../../StrikeOptions.tsx";
import { meleeFlanking, useStrikes } from "../../useStrikes.tsx";
import { LockedNote } from "./LockedNote.tsx";

/**
 * A weapon's attack and damage on its inventory row, as one split roll: the attack roll, the
 * damage roll, then the whole breakdown. It rolls, offers and spends as the weapon's row on the
 * Attacks card does, through the same `useStrikes`, with no override, which the inventory row does
 * not save. While a form holds the character, as on the Attacks card, the weapon's rolls dim and roll
 * nothing; its breakdown still opens, headed by `note` or the form's name.
 */
export function InventoryStrike({
  character,
  derived,
  attack,
  name,
  note,
}: {
  character: CharacterRecord;
  derived: CharacterDerived;
  attack: Attack;
  name: string;
  /** Why the weapon cannot roll while a form holds the character, atop its breakdown. */
  note?: ReactNode;
}) {
  const strikes = useStrikes(character, derived);
  // The form itself, not its loaded stat block, since the weapon merges the moment it starts.
  const form = useCharacterState(character.id).data?.state;
  const formName = (form?.polymorph ?? form?.wildShape)?.name;
  const locked = formName !== undefined;
  const { definition } = character;
  const {
    notes,
    attackTaken,
    damageTaken,
    breakdown,
    attackRoll,
    damageRoll,
    afterDamage,
    attackOptions,
    damageOptions,
  } = strikes.strike({
    key: attack.entry,
    name,
    rowKey: overrideKey("attacks", attack, definition),
    overrideKey: undefined,
    ability: attack.ability,
    attack,
    flanking: meleeFlanking(attack, definition),
    beforeRoll: attack.ammunition ? () => strikes.spend(attack, name) : undefined,
    untyped: true,
    notes: strikes.refusal(attack) && (
      <p role="alert" className="text-error text-label">
        {strikes.refusal(attack)}
      </p>
    ),
  });
  // A disabled fieldset disables every control inside it, however deep.
  const lock = (roll: ReactNode) =>
    locked ? (
      <fieldset disabled className="contents">
        <span className="flex opacity-50">{roll}</span>
      </fieldset>
    ) : (
      roll
    );
  const split = (
    <SplitRoll
      name={name}
      outlined={strikes.rolling}
      wide
      second={damageRoll && lock(damageRoll)}
      info={
        <>
          {locked && (
            <p className="border-border border-b px-3 py-2">
              {note ?? <LockedNote>Can't be wielded in {formName} form</LockedNote>}
            </p>
          )}
          <AttackBreakdown
            name={name}
            attack={breakdown.attack}
            overrideKey={undefined}
            part="all"
            effects={breakdown.effects}
            {...(breakdown.dice && { dice: breakdown.dice })}
          />
        </>
      }
    >
      {lock(attackRoll)}
    </SplitRoll>
  );
  return (
    <StrikeOptions
      name={name}
      attackOptions={attackOptions}
      damageOptions={damageOptions}
      attackTaken={attackTaken}
      damageTaken={damageTaken}
    >
      {(button) => (
        <span className={"flex flex-wrap items-center gap-1"}>
          {split}
          {!locked && (
            <>
              {afterDamage}
              {strikes.rolling && button}
              {notes}
            </>
          )}
          <Announcer announced={strikes.replace.announced} />
        </span>
      )}
    </StrikeOptions>
  );
}
