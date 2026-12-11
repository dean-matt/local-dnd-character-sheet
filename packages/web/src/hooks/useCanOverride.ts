import { useContext } from "react";
import { SaveOverride } from "../components/overrideContext.ts";

/** Whether a breakdown can offer to type over its value: the page saves overrides and a key names it. */
export function useCanOverride(overrideKey: string | undefined) {
  return useContext(SaveOverride) !== null && overrideKey !== undefined;
}
