import { type Derived, derivedValue, type RollEffectEntry, type RollOption } from "@dnd/character";
import { useContext } from "react";
import { useRollingFor } from "../../../hooks/useRollingFor.ts";
import { useRollOptionsSlot } from "../../../hooks/useRollOptionsSlot.ts";
import { rollTerms } from "../../../lib/rollTerms.ts";
import { ModeRoll } from "../../ModeRoll.tsx";
import { OptionsGrid } from "../../OptionsGrid.tsx";
import { OverrideMark } from "../../OverrideMark.tsx";
import { SaveOverride } from "../../overrideContext.ts";
import { RollOptionsButton } from "../../RollOptionsButton.tsx";
import { RollOptionsAdds, RollOptionsSlot } from "../../rollOptionsContext.ts";
import { SplitRoll } from "../../SplitRoll.tsx";
import { FailureChips } from "../FailureChips.tsx";
import { FormLines } from "../FormLines.tsx";
import { FormMark } from "../FormMark.tsx";
import type { FormSource } from "../formSource.ts";
import { RollBreakdown } from "../RollBreakdown.tsx";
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
  className = "ms-auto",
  tight,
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
  /** Places the roll in its row: at the end of a list row, or centered in a tile. */
  className?: string;
  /** Narrows the roll button, for a tile. */
  tight?: boolean;
}) {
  const rolling = useRollingFor() !== null;
  const save = useContext(SaveOverride);
  const { setSlot, provided, on } = useRollOptionsSlot();
  // A value a form supplies is none of the character's, so no override of it saves.
  const editable = save !== null && !from?.own;
  const explained =
    (modifier.terms ?? []).length > 0 || modifier.manual !== null || effects.length > 0;
  const breakdown = (explained || editable || from) && (
    <RollBreakdown
      columns={[
        {
          title: "Modifier",
          name: roll,
          value: modifier,
          format: signed,
          overrideKey: from?.own ? undefined : overrideKey,
          children: from && <FormLines from={from} format={signed} />,
        },
      ]}
      effects={effects}
    />
  );
  return (
    <RollOptionsSlot.Provider value={provided}>
      <RollOptionsAdds.Provider value={{ title: "Adds", rows: null, on }}>
        <span className={`flex items-center gap-1 ${className}`}>
          {failures && <FailureChips roll={roll} origin={origin} />}
          {from?.own && <FormMark form={from.form} silent />}
          <SplitRoll outlined={rolling} name={roll} info={breakdown} wide>
            <ModeRoll
              effects={effects}
              options={options}
              label={label}
              type={type}
              origin={origin}
              bonus={derivedValue(modifier)}
              terms={rollTerms(modifier)}
              badgeSide="start"
              tight={tight}
            />
          </SplitRoll>
          {modifier.manual !== null && <OverrideMark computed={signed(modifier.computed)} />}
          {from?.own && <span className="sr-only">, from {from.form}</span>}
          {rolling && (
            <RollOptionsButton name={label} on={on} size="size-6.5">
              <OptionsGrid columns={2}>
                <div ref={setSlot} className="contents" />
              </OptionsGrid>
            </RollOptionsButton>
          )}
        </span>
      </RollOptionsAdds.Provider>
    </RollOptionsSlot.Provider>
  );
}
