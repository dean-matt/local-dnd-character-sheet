import type { HitPointMaximumReduction } from "@dnd/character";
import { useState } from "react";
import { z } from "zod";
import { Field } from "../../../Field/Field.tsx";
import { OptionsColumn } from "../../../OptionsColumn.tsx";
import { count, parseCount, WHOLE } from "./hitPointFields.ts";
import { HATCH } from "./hitPointRing.ts";
import { SwatchTitle } from "./SwatchTitle.tsx";

/**
 * The Reduction column of the hit point maximum's breakdown: the amount, whether it lasts past a
 * long rest, and the maximum it leaves. Where `keptBy` names a feature, its sentence stands in
 * place of the field. `reduce` takes the reduction held when the write starts and gives the one
 * to hold, or `undefined` to write nothing.
 */
export function ReductionColumn({
  held,
  keptBy,
  unreduced,
  leaves,
  reduce,
}: {
  held: HitPointMaximumReduction | null;
  keptBy: string | null | undefined;
  unreduced: number;
  leaves: number;
  reduce: (
    change: (held: HitPointMaximumReduction | null) => HitPointMaximumReduction | null | undefined,
  ) => Promise<void>;
}) {
  const [lastingError, setLastingError] = useState<string>();
  return (
    <OptionsColumn
      title={<SwatchTitle label="Reduction" swatch={HATCH} />}
      figure={<span className="font-bold text-number">{held ? `−${held.amount}` : 0}</span>}
    >
      {keptBy ? (
        <p className="text-muted">{keptBy} keeps the maximum from being reduced.</p>
      ) : (
        <>
          <div className="flex items-center justify-between gap-4">
            <span aria-hidden="true" className="text-muted">
              Reduce by
            </span>
            <Field
              mode="edit"
              label="Hit point maximum reduction"
              labelHidden
              current={held?.amount ?? 0}
              format={count}
              parse={parseCount}
              schema={z.int(WHOLE).max(unreduced - 1, {
                error: `The reduction is less than the maximum, ${unreduced}.`,
              })}
              inputMode="numeric"
              placeholder="0"
              inputClassName="w-16 py-0.5 text-right"
              onSave={(amount: number) =>
                reduce((latest) =>
                  amount === 0
                    ? null
                    : { amount, clearsOnLongRest: latest?.clearsOnLongRest ?? true },
                )
              }
            />
          </div>
          {held && (
            <>
              <label className="flex items-center gap-1.5 text-muted">
                <input
                  type="checkbox"
                  checked={!held.clearsOnLongRest}
                  onChange={() => {
                    setLastingError(undefined);
                    reduce((latest) =>
                      latest
                        ? { ...latest, clearsOnLongRest: !latest.clearsOnLongRest }
                        : undefined,
                    ).catch((error) =>
                      setLastingError(error instanceof Error ? error.message : "Save failed."),
                    );
                  }}
                />
                Lasts past a long rest
              </label>
              <p>Leaves a maximum of {leaves}.</p>
            </>
          )}
          {lastingError && (
            <p role="alert" className="text-error">
              The reduction was not changed: {lastingError}
            </p>
          )}
        </>
      )}
    </OptionsColumn>
  );
}
