import { derivedValue } from "@dnd/character";
import type { FormSource } from "./formSource.ts";

/** The character's own value beside a form's, and the two bonuses Wild Shape compared. */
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
          Modifier and proficiency {format(from.compared.own)}, {from.form}'s stat block{" "}
          {format(from.compared.form)}:{" "}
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
