import type { RollEffectEntry } from "@dnd/character";
import type { Attack } from "../../../attack.ts";
import { MergedNote } from "../MergedNote.tsx";
import { AttackChips } from "./AttackChips/AttackChips.tsx";

/**
 * An item row's attack chips, after the note naming the form `merged` the item merged into and
 * the effects it `lost`. A merged weapon's chips dim, since it cannot attack until the form ends.
 */
export function RowActions({
  name,
  attack,
  effects,
  merged,
  lost,
}: {
  name: string;
  attack: Attack | undefined;
  /** The advantage and disadvantage on the attack's roll. */
  effects: readonly RollEffectEntry[];
  merged: string | null;
  lost: string;
}) {
  return (
    <>
      {merged && <MergedNote form={merged} lost={lost} />}
      {attack &&
        (merged ? (
          <span className="flex flex-wrap items-center gap-1.5 opacity-50">
            <AttackChips name={name} attack={attack} effects={effects} />
          </span>
        ) : (
          <AttackChips name={name} attack={attack} effects={effects} />
        ))}
    </>
  );
}
