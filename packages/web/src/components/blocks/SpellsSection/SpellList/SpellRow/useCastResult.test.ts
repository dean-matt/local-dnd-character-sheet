import type { SpellCastOption } from "@dnd/character";
import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { setRolling } from "../../../../../lib/rolling.ts";
import { useCastResult } from "./useCastResult.ts";

const option = { level: 1 } as SpellCastOption;

describe("useCastResult", () => {
  it("gives the range of the dice with rolling off and none where they do not parse", () => {
    setRolling(false);
    const parsed = renderHook(() => useCastResult(true, option, [], () => "2d6"));
    expect(parsed.result.current.range).toMatchObject({ min: 2, max: 12 });

    const broken = renderHook(() => useCastResult(true, option, [], () => "??"));
    expect(broken.result.current.range).toBeUndefined();
  });

  it("asks for nothing while rolling is on", () => {
    const { result } = renderHook(() => useCastResult(true, option, [], () => "2d6"));
    expect(result.current.range).toBeUndefined();
  });
});
