import type { RollEffectEntry } from "@dnd/character";
import { useRolling } from "../../../../hooks/useRolling.ts";
import { ExtraDieInput } from "../../../ExtraDieInput.tsx";
import { RollEffectChip } from "../../RollEffectChip.tsx";
import { DeathSaveEntry } from "./DeathSaveEntry.tsx";

/**
 * The controls that make a death save: a button that rolls it, with the effects on it and a die
 * to add, or, where Display has rolling off, the fields for one made at the table.
 */
export function DeathSaveControls({
  busy,
  className,
  effects,
  extra,
  extraError,
  onExtra,
  onRoll,
  onEnter,
}: {
  busy: boolean;
  className: string;
  effects: readonly RollEffectEntry[];
  extra: string;
  extraError: string | undefined;
  onExtra: (extra: string) => void;
  onRoll: () => void;
  onEnter: (d20: number, bonus: number) => Promise<void>;
}) {
  const rolling = useRolling();
  if (!rolling) return <DeathSaveEntry busy={busy} className={className} onEnter={onEnter} />;
  return (
    <>
      <button type="button" aria-disabled={busy} onClick={onRoll} className={className}>
        Roll death save
      </button>
      <RollEffectChip roll="Death save" effects={effects} />
      <ExtraDieInput
        label="Death save"
        value={extra}
        onChange={onExtra}
        error={extraError}
        describedBy="death-save-extra-error"
      />
    </>
  );
}
