import { type CharacterDerived, defaultCharacterState } from "@dnd/character";
import { describe, expect, it } from "vitest";
import { featureRestore } from "./useFeatureRestore.ts";

const feature = { name: "Defensive Field", source: "TCE" };
const roll = () => ({ notation: "4", total: 4, dice: [], modifier: 4, critical: false });
const held = { ...defaultCharacterState(), hitPoints: { current: 10, temporary: 9 } };

const derivedWith = (replaces: boolean) =>
  ({
    hitPointMaximum: { computed: 30, manual: null, terms: [] },
    featureRestores: [
      {
        feature,
        kind: "tempHp",
        others: false,
        dice: null,
        bonus: 4,
        ...(replaces && { replaces }),
      },
    ],
  }) as unknown as CharacterDerived;

describe("featureRestore temporary hit points", () => {
  it("keeps the higher temporary hit points and says so", () => {
    const { state, text } = featureRestore(derivedWith(false), feature, held, 1, roll);
    expect(state.hitPoints.temporary).toBe(9);
    expect(text).toEqual(["Defensive Field: kept 9 temporary hit points over 4"]);
  });

  it("sets a replacing restore over a higher amount and says it gained them", () => {
    const { state, text } = featureRestore(derivedWith(true), feature, held, 1, roll);
    expect(state.hitPoints.temporary).toBe(4);
    expect(text).toEqual(["Defensive Field: gained 4 temporary hit points"]);
  });
});

describe("featureRestore all hit points", () => {
  it("says all of another creature's hit points, rolls nothing and leaves the state", () => {
    const transmuter = { name: "Master Transmuter", source: "PHB" };
    const derived = {
      featureRestores: [
        { feature: transmuter, kind: "heal", others: true, dice: null, bonus: 0, all: true },
      ],
    } as unknown as CharacterDerived;
    const { state, text, rolls } = featureRestore(derived, transmuter, held, 1, roll);
    expect(state).toEqual(held);
    expect(rolls).toEqual([]);
    expect(text).toEqual(["Master Transmuter: all hit points to restore to another creature"]);
  });
});
