import { useContext } from "react";
import { RollingFor } from "../components/rollerContext.ts";
import { useRolling } from "./useRolling.ts";

/** The id of the character whose sheet is open, or null where none is or Display has rolling off. */
export function useRollingFor(): string | null {
  const characterId = useContext(RollingFor);
  const rolling = useRolling();
  return rolling ? characterId : null;
}
