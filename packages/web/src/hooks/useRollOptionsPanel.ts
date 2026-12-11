import { useCallback, useMemo, useState } from "react";

/**
 * A row's Roll options popover: the element its rolls put their options in, which exists only
 * while the popover is open, the value `RollOptionsSlot` provides them, and how many options
 * are on, `taken` of them held by the row itself.
 */
export function useRollOptionsPanel(taken = 0) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const count = useCallback(
    (id: string, on: number) => setCounts((now) => (now[id] === on ? now : { ...now, [id]: on })),
    [],
  );
  const provided = useMemo(() => ({ panel: slot, count }), [slot, count]);
  const on = Object.values(counts).reduce((sum, each) => sum + each, taken);
  return { setSlot, provided, on };
}
