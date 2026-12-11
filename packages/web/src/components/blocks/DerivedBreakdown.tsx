import type { Derived } from "@dnd/character";
import type { ReactNode } from "react";
import { z } from "zod";
import { useCanOverride } from "../../hooks/useCanOverride.ts";
import { TermList } from "../TermList.tsx";
import { OverrideField } from "./OverrideField.tsx";

/**
 * The terms behind a derived number and, where an `overrideKey` names it on the character
 * page, a field that types over it. An overridden value names its computed one in place of
 * the terms, which no longer add up to what the sheet shows. Clearing the field drops the
 * override, and the terms return. `termList` draws the terms, one per line by default.
 * `children` go between the terms and the field.
 *
 * `schema` must match the field's own in `characterDerivedSchema`: `applyOverrides` drops a
 * value that schema refuses without a word, so a looser one here saves an override that never shows.
 */
export function DerivedBreakdown({
  name,
  label = "Override",
  value,
  format,
  overrideKey,
  schema = z.int(),
  termList = (terms) => <TermList terms={terms} />,
  children,
}: {
  name: string;
  label?: string;
  value: Derived<number>;
  format: (value: number) => string;
  overrideKey?: string;
  schema?: z.ZodType<number>;
  termList?: (terms: readonly { label: string; value: number }[]) => ReactNode;
  children?: ReactNode;
}) {
  const terms = value.terms ?? [];
  const editable = useCanOverride(overrideKey);
  return (
    <div className="flex flex-col gap-1.5">
      {value.manual !== null ? (
        <p>
          Overridden from {format(value.computed)}.
          {editable && " Clear the override to return to it."}
        </p>
      ) : (
        terms.length > 0 && termList(terms)
      )}
      {children}
      {editable && overrideKey !== undefined && (
        <OverrideField
          name={name}
          label={label}
          value={value}
          overrideKey={overrideKey}
          schema={schema}
        />
      )}
    </div>
  );
}
