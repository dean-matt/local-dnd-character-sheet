import { type Derived, derivedValue, type RollEffectEntry, type RollOption } from "@dnd/character";
import { useContext } from "react";
import { useRollingFor } from "../../../hooks/useRollingFor.ts";
import { useRollOptionsPanel } from "../../../hooks/useRollOptionsPanel.ts";
import { rollTerms } from "../../../lib/rollTerms.ts";
import { ModeRoll } from "../../ModeRoll.tsx";
import { OverrideMark } from "../../OverrideMark.tsx";
import { SaveOverride } from "../../overrideContext.ts";
import { RollOptionsButton } from "../../RollOptionsButton.tsx";
import { RollOptionsSlot } from "../../rollOptionsContext.ts";
import { SplitRoll } from "../../SplitRoll.tsx";
import { DerivedBreakdown } from "../DerivedBreakdown.tsx";
import { FailureChips } from "../FailureChips.tsx";
import { FormLines } from "../FormLines.tsx";
import { FormMark } from "../FormMark.tsx";
import type { FormSource } from "../formSource.ts";
import { RollEffectLines } from "../RollEffectLines.tsx";
import { signed } from "../signed.ts";

/**
 * A save's or check's roll at the end of its row: the mark of a form that supplies the
 * modifier, the modifier as the button that rolls it, with the mode's badge before it, and the
 * button that opens its breakdown: the terms, each advantage and disadvantage with its source,
 * and the override. Then a Roll options button opens a panel spanning the row beneath. With
 * rolling off the modifier is text and there is no panel.
 */
export function ProficiencyRoll({
  roll,
  label,
  type,
  origin,
  modifier,
  overrideKey,
  effects,
  options,
  failures,
  from,
}: {
  /** What the row rolls, such as "Stealth check", naming its controls. */
  roll: string;
  /** The roll's label in the log. */
  label: string;
  type: "check" | "save";
  origin: string;
  modifier: Derived<number>;
  overrideKey: string;
  effects: readonly RollEffectEntry[];
  options: readonly RollOption[];
  /** Offers the automatic failures held conditions give a check. */
  failures: boolean;
  from: FormSource | undefined;
}) {
  const rolling = useRollingFor() !== null;
  const save = useContext(SaveOverride);
  const { panelId, open, setOpen, setSlot, provided, on } = useRollOptionsPanel();
  // A value a form supplies is none of the character's, so no override of it saves.
  const editable = save !== null && !from?.own;
  const explained =
    (modifier.terms ?? []).length > 0 || modifier.manual !== null || effects.length > 0;
  const breakdown = (explained || editable || from) && (
    <DerivedBreakdown
      name={roll}
      value={modifier}
      format={signed}
      overrideKey={from?.own ? undefined : overrideKey}
    >
      {from && <FormLines from={from} format={signed} />}
      <RollEffectLines effects={effects} />
    </DerivedBreakdown>
  );
  return (
    <RollOptionsSlot.Provider value={provided}>
      <span className="ms-auto flex items-center gap-1">
        {failures && <FailureChips roll={roll} origin={origin} />}
        {from?.own && <FormMark form={from.form} silent />}
        <SplitRoll outlined={rolling} name={roll} info={breakdown}>
          <ModeRoll
            effects={effects}
            options={options}
            label={label}
            type={type}
            origin={origin}
            bonus={derivedValue(modifier)}
            terms={rollTerms(modifier)}
            badgeSide="start"
          />
        </SplitRoll>
        {modifier.manual !== null && <OverrideMark computed={signed(modifier.computed)} />}
        {from?.own && <span className="sr-only">, from {from.form}</span>}
        {rolling && (
          <RollOptionsButton
            name={label}
            on={on}
            open={open}
            panelId={panelId}
            onToggle={() => setOpen(!open)}
            size="size-6.5"
          />
        )}
      </span>
      {open && rolling && (
        <section
          id={panelId}
          aria-label={`${label} roll options`}
          className="mb-1 basis-full rounded-control bg-subtle p-2.5"
        >
          <div ref={setSlot} />
        </section>
      )}
    </RollOptionsSlot.Provider>
  );
}
