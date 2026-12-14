import { derivedValue } from "@dnd/character";
import type { FormSource } from "./formSource.ts";
import { signed } from "./signed.ts";

/** The character's own value, in the value's `format`, and the two bonuses Wild Shape compared, signed. */
export function FormLines({
  from,
  format,
}: {
  from: FormSource;
  format: (value: number) => string;
}) {
  return (
    <>
      {from.compared && (
        <p className="text-muted">
          Modifier and proficiency {signed(from.compared.own)}, {from.form}'s stat block{" "}
          {signed(from.compared.form)}:{" "}
          {from.compared.form > from.compared.own
            ? "the stat block applies."
            : "modifier and proficiency apply."}
        </p>
      )}
      {from.own && (
        <p className="text-muted">
          Own {format(derivedValue(from.own))}, back when {from.form} ends.
        </p>
      )}
    </>
  );
}
