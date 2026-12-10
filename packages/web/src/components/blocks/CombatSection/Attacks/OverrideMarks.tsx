import type { Derived } from "@dnd/character";
import { OverrideMark } from "../../../OverrideMark.tsx";

/** A mark for each of a row's numbers that an override replaces, naming what it computed. */
export function OverrideMarks({
  fields,
}: {
  fields: readonly {
    what: string;
    value: Derived<number> | undefined;
    format: (n: number) => string;
  }[];
}) {
  return fields.map(
    ({ what, value, format }) =>
      value &&
      value.manual !== null && (
        <OverrideMark key={what} computed={`${what} ${format(value.computed)}`} />
      ),
  );
}
