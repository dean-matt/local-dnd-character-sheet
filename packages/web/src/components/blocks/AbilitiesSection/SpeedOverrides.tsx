import type { Derived } from "@dnd/character";
import type { ContextType } from "react";
import { OVERRIDE_FOOTER } from "../../../lib/breakdownStyles.ts";
import { capitalize } from "../../../lib/capitalize.ts";
import { Field } from "../../Field/Field.tsx";
import type { SaveOverride } from "../../overrideContext.ts";
import { MODE_SCHEMA, MODES, modeOf, type Speed } from "./speedModes.ts";

/** A field per movement mode, side by side, each editing that mode's stored speed. */
export function SpeedOverrides({
  speed,
  save,
}: {
  speed: Derived<Speed>;
  save: NonNullable<ContextType<typeof SaveOverride>>;
}) {
  return (
    <div className={OVERRIDE_FOOTER}>
      <span className="text-label text-muted">Override, in feet</span>
      <div className="grid grid-cols-5 gap-1.5">
        {MODES.map((mode) => (
          <div key={mode} className="flex min-w-0 flex-col gap-0.5">
            <span aria-hidden="true" className="text-label text-muted">
              {capitalize(mode)}
            </span>
            <Field
              mode="edit"
              label={`${capitalize(mode)} speed override`}
              labelHidden
              value={modeOf(speed, mode)}
              format={(value) => (value === undefined ? "" : String(value))}
              parse={(raw) => (/^\d+$/.test(raw.trim()) ? Number(raw.trim()) : Number.NaN)}
              schema={MODE_SCHEMA[mode]}
              inputClassName="w-full py-0.5 text-right"
              onSave={(next: number | undefined | null) =>
                save(`speed.${mode}`, next === speed.computed[mode] ? null : (next ?? null))
              }
            />
          </div>
        ))}
      </div>
    </div>
  );
}
