import type { ClassGrants } from "@dnd/catalog";
import type { CharacterDefinition } from "@dnd/character";
import { describe, expect, it } from "vitest";
import { withFeatureChoice } from "../../../lib/featureChoices.ts";
import { featureAsks, unmade, withDecision, withFeatureDecisions } from "./featureAsks.ts";

type Choices = CharacterDefinition["featureChoices"];

const xphb = (name: string) => ({ name, source: "XPHB" });
const feature = (name: string, extra: object = {}) => ({
  name,
  source: "XPHB",
  level: 1,
  json: { name, source: "XPHB" },
  ...extra,
});
const grants: ClassGrants = {
  level: 1,
  resources: [],
  spellSlots: [],
  optionalFeatures: [],
  features: [
    feature("Style", { choose: 1 }),
    feature("Archery", { offeredBy: xphb("Style") }),
    feature("Defense", { offeredBy: xphb("Style") }),
  ],
};
const owner = { className: "Fighter", classSource: "XPHB" };
const asks = featureAsks([{ owner, row: xphb("Fighter"), grants }], undefined);
const style = { ...owner, name: "Style", source: "XPHB", level: 1 };

describe("featureAsks", () => {
  it("asks for the option a feature offers until one is held", () => {
    expect(asks.offerings).toEqual([
      { feature: style, options: [xphb("Archery"), xphb("Defense")] },
    ]);
    expect(unmade([], asks)).toBe(1);
    expect(unmade(withFeatureChoice([], style, [xphb("Archery")]), asks)).toBe(0);
  });

  it("lays a decision over what the definition holds, leaving out one no feature asks for", () => {
    const held: Choices = [{ feature: style, options: [xphb("Defense")] }];
    const stray = { ...style, className: "Rogue" };
    const decided: Choices = [
      { feature: style, options: [xphb("Archery")] },
      { feature: stray, options: [xphb("Archery")] },
    ];
    expect(withFeatureDecisions(held, decided, asks)).toEqual([
      { feature: style, options: [xphb("Archery")] },
    ]);
    expect(
      withDecision([], held, style, (choices) =>
        withFeatureChoice(choices, style, [xphb("Archery")]),
      ),
    ).toEqual([{ feature: style, options: [xphb("Archery")] }]);
  });
});
