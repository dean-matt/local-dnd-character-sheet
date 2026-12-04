import type { CharacterDerived } from "@dnd/character";
import { describe, expect, it } from "vitest";
import { restoresWithoutUse } from "./restoreChoice.ts";

const derived = (restores: object[]) =>
  ({ featureRestores: restores }) as unknown as CharacterDerived;

describe("restoresWithoutUse", () => {
  const tundra = { feature: { name: "Tundra", source: "XGE" }, kind: "tempHp", others: true };

  it("shows Tundra's amount as its own row when no use or effect starts it", () => {
    expect(restoresWithoutUse(derived([tundra]), { name: "Tundra" }, "XGE", true)).toBe(true);
  });

  it("does not show an amount for another feature, a startable one, or a rich row", () => {
    expect(restoresWithoutUse(derived([tundra]), { name: "Sea" }, "XGE", true)).toBe(false);
    expect(
      restoresWithoutUse(derived([{ ...tundra, on: "start" }]), { name: "Tundra" }, "XGE", true),
    ).toBe(false);
    expect(restoresWithoutUse(derived([tundra]), { name: "Tundra" }, "XGE", false)).toBe(false);
    expect(restoresWithoutUse(undefined, { name: "Tundra" }, "XGE", true)).toBe(false);
  });
});
