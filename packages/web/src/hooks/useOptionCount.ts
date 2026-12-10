import { useContext, useEffect } from "react";
import { RollOptionsSlot } from "../components/rollOptionsContext.ts";

/** Reports `on` options held by `id` to the row's panel, and none once the holder unmounts. */
export function useOptionCount(id: string, on: number) {
  const slot = useContext(RollOptionsSlot);
  useEffect(() => {
    if (!slot) return;
    slot.count(id, on);
    return () => slot.count(id, 0);
  }, [slot, id, on]);
}
