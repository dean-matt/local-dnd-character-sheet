import type { ReactNode } from "react";
import { MergedNote } from "../MergedNote.tsx";

/**
 * An item row's attack and damage rolls, `strike`, after the note naming the form `merged` the
 * item merged into and the effects it `lost`.
 */
export function RowActions({
  strike,
  merged,
  lost,
}: {
  strike: ReactNode;
  merged: string | null;
  lost: string;
}) {
  return (
    <>
      {merged && <MergedNote form={merged} lost={lost} />}
      {strike}
    </>
  );
}
