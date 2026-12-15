import type { ReactNode } from "react";
import { MergedNote } from "../MergedNote.tsx";

/**
 * An item row's attack and damage rolls, `strike`, or else the note naming the form `merged` the
 * item merged into and the effects it `lost`. A weapon's breakdown holds that note instead, so the
 * row keeps its layout when a form starts.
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
      {merged && !strike && <MergedNote form={merged} lost={lost} />}
      {strike}
    </>
  );
}
