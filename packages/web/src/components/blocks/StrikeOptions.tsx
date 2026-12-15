import type { ReactNode } from "react";
import { useRollOptionsSlot } from "../../hooks/useRollOptionsSlot.ts";
import { OptionsColumn } from "../OptionsColumn.tsx";
import { OptionsGrid } from "../OptionsGrid.tsx";
import { RollOptionsButton } from "../RollOptionsButton.tsx";
import { RollOptionsAdds, RollOptionsSlot } from "../rollOptionsContext.ts";

/**
 * The Roll options of one strike: the context its rolls put their options through, around
 * `children`, which places `button`, the Roll options button. Its attack section takes the
 * options the attack roll offers, then `attackOptions`; its damage section takes
 * `damageOptions`. It counts the options on, `attackTaken` and `damageTaken` of them held by the
 * caller.
 */
export function StrikeOptions({
  name,
  attackOptions,
  damageOptions,
  attackTaken = 0,
  damageTaken = 0,
  children,
}: {
  name: string;
  attackOptions?: ReactNode;
  damageOptions?: ReactNode;
  attackTaken?: number;
  damageTaken?: number;
  children: (button: ReactNode) => ReactNode;
}) {
  const { setSlot, provided, on } = useRollOptionsSlot(attackTaken + damageTaken);
  return (
    <RollOptionsSlot.Provider value={provided}>
      <RollOptionsAdds.Provider
        value={{ title: "To hit", rows: attackOptions, on: on - damageTaken }}
      >
        {children(
          <RollOptionsButton name={name} on={on} size="size-6.5">
            <OptionsGrid columns={3}>
              <div ref={setSlot} className="contents" />
              <OptionsColumn title="Damage" on={damageTaken}>
                {damageOptions ?? (
                  <p className="text-label text-muted">Nothing adds to this damage.</p>
                )}
              </OptionsColumn>
            </OptionsGrid>
          </RollOptionsButton>,
        )}
      </RollOptionsAdds.Provider>
    </RollOptionsSlot.Provider>
  );
}
