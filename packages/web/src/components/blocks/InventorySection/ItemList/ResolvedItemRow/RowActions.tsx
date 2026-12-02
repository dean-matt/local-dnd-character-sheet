import type { Attack } from "../../../attack.ts";
import { AttackChips } from "./AttackChips/AttackChips.tsx";
import { MergedNote } from "./MergedNote.tsx";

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
