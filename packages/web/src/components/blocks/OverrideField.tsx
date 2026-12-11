import type { Derived } from "@dnd/character";
import { type ReactNode, useContext } from "react";
import { z } from "zod";
import { Field } from "../Field/Field.tsx";
import { SaveOverride } from "../overrideContext.ts";

/**
 * A sign, digits and a decimal fraction only, so `Number` cannot read "1e1" or "0x1E" as a
 * value nobody typed. The fraction is for carrying capacity, whose pounds need not be whole.
 */
const parseNumber = (raw: string) =>
  /^[+-]?\d+(\.\d+)?$/.test(raw.trim()) ? Number(raw.trim()) : Number.NaN;

/**
 * A labelled field that types over a derived number; clearing it drops the override.
 * `schema` must match the field's own in `characterDerivedSchema`: `applyOverrides` drops a
 * value that schema refuses without a word, so a looser one here saves an override that never shows.
 */
export function OverrideField({
  name,
  label = "Override",
  value,
  overrideKey,
  schema = z.int(),
}: {
  name: string;
  label?: ReactNode;
  value: Derived<number>;
  overrideKey: string;
  schema?: z.ZodType<number>;
}) {
  const save = useContext(SaveOverride);
  return (
    <div className="flex items-center justify-between gap-4">
      <span aria-hidden="true" className="text-muted">
        {label}
      </span>
      <Field
        mode="edit"
        label={`${name} override`}
        labelHidden
        value={value}
        format={String}
        parse={parseNumber}
        schema={schema}
        inputClassName="w-16 py-0.5 text-right"
        onSave={(next: number | null) => save?.(overrideKey, next) ?? Promise.resolve()}
      />
    </div>
  );
}
