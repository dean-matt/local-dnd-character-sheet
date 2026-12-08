import { useState } from "react";
import { typedResult } from "../../../../lib/typedRoll.ts";
import { ResultInput } from "../../../ResultInput.tsx";

/**
 * Where Display has rolling off, the fields for a death save made at the table: the d20 and any
 * bonus added to it. `onEnter` hears both once they are valid, and the fields clear.
 */
export function DeathSaveEntry({
  busy,
  className,
  onEnter,
}: {
  busy: boolean;
  className: string;
  onEnter: (d20: number, bonus: number) => Promise<void>;
}) {
  const [d20, setD20] = useState("");
  const [bonus, setBonus] = useState("");
  const face = typedResult(d20, 1, 20);
  const added = bonus === "" ? 0 : typedResult(bonus, -20, 20);
  const ready = face !== undefined && added !== undefined;
  return (
    <>
      <ResultInput label="Death save d20 result" value={d20} onChange={setD20} min={1} max={20} />
      <ResultInput
        label="Death save bonus"
        value={bonus}
        onChange={setBonus}
        min={-20}
        max={20}
        placeholder="Bonus"
      />
      <button
        type="button"
        aria-disabled={busy || !ready}
        onClick={async () => {
          if (busy || !ready) return;
          await onEnter(face, added);
          setD20("");
          setBonus("");
        }}
        className={className}
      >
        Enter death save
      </button>
    </>
  );
}
