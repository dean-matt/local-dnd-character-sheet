import { type CharacterDerived, characterDerivedSchema, derivedValue } from "@dnd/character";
import { useContext } from "react";
import { BREAKDOWN_WIDTH, OVERRIDE_FOOTER } from "../../../lib/breakdownStyles.ts";
import { capitalize } from "../../../lib/capitalize.ts";
import { dropSaveToast, raiseSaveToast } from "../../../lib/saveToasts.ts";
import { Field } from "../../Field/Field.tsx";
import { FormField } from "../../FormField.tsx";
import { OptionsColumn } from "../../OptionsColumn.tsx";
import { SaveOverride } from "../../overrideContext.ts";
import { Popover } from "../../Popover.tsx";
import { Select } from "../../Select.tsx";

const SIZES = characterDerivedSchema.shape.size.shape.computed.options;
const TOAST_ID = "size-override";

/**
 * The race's size, behind a breakdown with one Size column listing each held feature that moved
 * it, and, on the character page, a footer with a pick that overrides it. An overridden size
 * names its computed one, struck through, in place of the features. Picking the computed size
 * drops the override rather than storing a copy of it. Like an ability score override, it shows
 * here and moves nothing else: carrying capacity reads the computed size.
 */
export function SizeValue({ size }: { size: CharacterDerived["size"] }) {
  const save = useContext(SaveOverride);
  const trigger = <Field mode="read" label="" labelHidden value={size} format={capitalize} />;
  const moved = size.terms.map(({ label }) => label);
  if (save === null && size.manual === null && moved.length === 0) return trigger;
  // A pick has no text to keep outlined, so a failed write raises its toast here.
  const pick = (next: string) => {
    save?.("size", next === size.computed ? null : next).then(
      () => dropSaveToast(TOAST_ID),
      (error: unknown) =>
        raiseSaveToast({
          id: TOAST_ID,
          field: "Size",
          message: error instanceof Error ? error.message : "Save failed.",
          retry: () => pick(next),
        }),
    );
  };
  return (
    <Popover
      trigger={trigger}
      triggerLabel={`Size ${capitalize(derivedValue(size))}${
        size.manual === null ? "" : `, overridden from ${capitalize(size.computed)}`
      }`}
      label="Size breakdown"
      wide
      breakdown
    >
      <div className={`flex flex-col ${BREAKDOWN_WIDTH[1]}`}>
        <OptionsColumn
          title="Size"
          figure={<span className="font-bold text-number">{capitalize(derivedValue(size))}</span>}
        >
          {size.manual !== null ? (
            <p className="text-muted">
              Computed value was <s>{capitalize(size.computed)}</s>
            </p>
          ) : (
            moved.length > 0 && (
              <ul className="flex flex-col gap-1">
                {moved.map((label) => (
                  <li key={label}>{label}</li>
                ))}
              </ul>
            )
          )}
        </OptionsColumn>
        {save !== null && (
          <div className={OVERRIDE_FOOTER}>
            <div className="flex items-center justify-between gap-4">
              <span aria-hidden="true" className="text-muted">
                Override
              </span>
              <FormField label="Size override" labelHidden>
                {(control) => (
                  <Select
                    {...control}
                    value={derivedValue(size)}
                    options={SIZES.map((option) => ({
                      value: option,
                      label:
                        option === size.computed
                          ? `${capitalize(option)} (computed)`
                          : capitalize(option),
                    }))}
                    onChange={pick}
                  />
                )}
              </FormField>
            </div>
          </div>
        )}
      </div>
    </Popover>
  );
}
