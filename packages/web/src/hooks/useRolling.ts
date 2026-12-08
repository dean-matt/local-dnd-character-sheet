import { useSyncExternalStore } from "react";
import { getRolling, subscribeRolling } from "../lib/rolling.ts";

/** Whether Display settings has in-app rolling on, re-rendering on each change. */
export function useRolling(): boolean {
  return useSyncExternalStore(subscribeRolling, getRolling);
}
