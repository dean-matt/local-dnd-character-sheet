import type { CharacterDerived } from "@dnd/character";
import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { setRolling } from "../../../lib/rolling.ts";
import { useTypedSpend } from "./useTypedSpend.tsx";

const derivedWith = (dice: string) =>
  ({ hitDieConditions: [{ when: "healing", dice }] }) as unknown as CharacterDerived;

describe("useTypedSpend", () => {
  it("asks for the extra dice with rolling off and takes a face with a total in range", () => {
    setRolling(false);
    const { result } = renderHook(() => useTypedSpend(derivedWith("1d4"), ["healing" as never]));
    expect(result.current.take(8)).toBeUndefined();
    expect(result.current.extra()).not.toBeNull();
  });

  it("asks for no extra dice where the notation does not parse, and does not throw", () => {
    setRolling(false);
    const { result } = renderHook(() => useTypedSpend(derivedWith("??"), ["healing" as never]));
    expect(result.current.extra()).toBeNull();
  });
});
