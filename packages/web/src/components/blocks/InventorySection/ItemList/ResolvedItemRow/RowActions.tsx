import type { ReactNode } from "react";
import { MergedNote } from "../MergedNote.tsx";

/**
 * An item row's attack and damage rolls, `strike`, after the note naming the form `merged` the
 * item merged into and the effects it `lost`. A merged weapon's rolls dim, since it cannot attack
 * until the form ends.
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
      {/* One wrapper either way, so the form ending keeps the strike's state rather than remounting it. */}
      {strike && <span className={merged ? "opacity-50" : undefined}>{strike}</span>}
    </>
  );
}
