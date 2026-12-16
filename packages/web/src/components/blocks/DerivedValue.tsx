import { type Derived, derivedValue } from "@dnd/character";
import { useContext } from "react";
import type { z } from "zod";
import { Field } from "../Field/Field.tsx";
import { SaveOverride } from "../overrideContext.ts";
import { Popover } from "../Popover.tsx";
import { FormLines } from "./FormLines.tsx";
import type { FormSource } from "./formSource.ts";
import { RollBreakdown } from "./RollBreakdown.tsx";
import { signed } from "./signed.ts";

/**
 * A derived number, behind a popover of one breakdown column: Modifier for a signed value,
 * Total for any other, then its terms and, on the character page, a footer with the field that
 * overrides it. With neither terms, an override nor anywhere to save one, it is the bare number.
 * A value `from` a form names, beneath its terms, the character's own and any bonuses Wild Shape
 * compared, and offers no override.
 */
export function DerivedValue({
  name,
  value,
  format = signed,
  named = false,
  overrideKey,
  schema,
  from,
}: {
  name: string;
  value: Derived<number>;
  format?: (value: number) => string;
  /** The surrounding term or row already names the value, so the field stays unlabeled rather than repeat it. */
  named?: boolean;
  /** The definition's `overrides` key for this value; without one it offers no override. */
  overrideKey?: string;
  schema?: z.ZodType<number>;
  from?: FormSource | undefined;
}) {
  const save = useContext(SaveOverride);
  const field = (
    <Field mode="read" label={named ? "" : name} labelHidden value={value} format={format} />
  );
  const terms = value.terms ?? [];
  // A value a form supplies is none of the character's, so no override of it saves.
  const editable = save !== null && overrideKey !== undefined && !from?.own;
  if (terms.length === 0 && value.manual === null && !editable && !from) return field;
  return (
    <Popover
      trigger={field}
      triggerLabel={`${name} ${format(derivedValue(value))}${
        value.manual === null ? "" : `, overridden from ${format(value.computed)}`
      }`}
      label={`${name} breakdown`}
      wide
      breakdown
    >
      <RollBreakdown
        columns={[
          {
            title: format === signed ? "Modifier" : "Total",
            name,
            value,
            format,
            overrideKey: from?.own ? undefined : overrideKey,
            schema,
            children: from && <FormLines from={from} format={format} />,
          },
        ]}
        effects={[]}
      />
    </Popover>
  );
}
