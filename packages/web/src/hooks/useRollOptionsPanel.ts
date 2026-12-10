import { useCallback, useId, useMemo, useState } from "react";

/**
 * A row's Roll options panel: whether it is open, the element its rolls put their options in,
 * the value `RollOptionsSlot` provides them, and how many options are on, `taken` of them held
 * by the row itself.
 */
export function useRollOptionsPanel(taken = 0) {
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const count = useCallback(
    (id: string, on: number) => setCounts((now) => (now[id] === on ? now : { ...now, [id]: on })),
    [],
  );
  const provided = useMemo(() => ({ panel: open ? slot : null, count }), [open, slot, count]);
  const on = Object.values(counts).reduce((sum, each) => sum + each, taken);
  return { panelId, open, setOpen, setSlot, provided, on };
}
