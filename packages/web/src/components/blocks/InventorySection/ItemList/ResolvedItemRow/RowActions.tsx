import type { Attack } from "../../../attack.ts";
import { MergedNote } from "../MergedNote.tsx";
import { AttackChips } from "./AttackChips/AttackChips.tsx";

/** An item row's attack chips, after the note naming the form `merged` the item merged into. */
export function RowActions({
  name,
  attack,
  merged,
}: {
  name: string;
  attack: Attack | undefined;
  merged: string | null;
}) {
  return (
    <>
      {merged && <MergedNote form={merged} />}
      {attack && <AttackChips name={name} attack={attack} />}
    </>
  );
}
