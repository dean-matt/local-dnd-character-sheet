import { describe, expect, it } from "vitest";
import { characterRecord } from "../test/records.ts";
import { featurePickRows, grantedByFeature } from "./featureSpellPicks.ts";

const levelled = (name: string, count: number) => {
  const class_ = { name, source: "PHB" };
  const { definition } = characterRecord("1", "Vex");
  return {
    class_,
    definition: { ...definition, levels: Array.from({ length: count }, () => ({ class: class_ })) },
  };
};

const pickedFor = (feature: string, class_: { name: string; source: string }, level: number) => ({
  kind: "classFeature" as const,
  ref: { name: feature, source: "PHB" },
  class: class_,
  level,
});

describe("grantedByFeature", () => {
  it("holds for a feature that adds a spell, not for one that marks a spell held", () => {
    const bard = levelled("Bard", 10);
    expect(grantedByFeature(bard.definition, pickedFor("Magical Secrets", bard.class_, 10))).toBe(
      true,
    );
    const wizard = levelled("Wizard", 18);
    expect(grantedByFeature(wizard.definition, pickedFor("Spell Mastery", wizard.class_, 18))).toBe(
      false,
    );
  });

  it("does not hold for a pick made for a row, or for a feature no longer held", () => {
    const bard = levelled("Bard", 9);
    expect(grantedByFeature(bard.definition, pickedFor("Magical Secrets", bard.class_, 10))).toBe(
      false,
    );
    expect(grantedByFeature(bard.definition, undefined)).toBe(false);
  });
});

describe("a homebrew effect on a feature that picks spells", () => {
  const bard = levelled("Bard", 10);
  const ruled = {
    ...bard.definition,
    homebrewEffects: new Map([
      ["Magical Secrets|PHB", [{ kind: "spells" as const, picks: [{ count: 3, from: "Bard" }] }]],
    ]),
  };
  const secrets = (definition: typeof bard.definition) =>
    featurePickRows(definition, [])
      .filter(({ feature }) => feature.name === "Magical Secrets")
      .map(({ pick }) => pick);

  it("owes the picks the effect rules in place of the recorded ones", () => {
    expect(secrets(bard.definition)).toEqual([{ count: 2, from: "any", counted: true }]);
    expect(secrets(ruled)).toEqual([{ count: 3, from: "Bard" }]);
  });

  it("marks a spell held where the effect has the feature pick from the spellbook", () => {
    const book = {
      ...bard.definition,
      homebrewEffects: new Map([
        ["Magical Secrets|PHB", [{ kind: "spells" as const, picks: [{ count: 2, from: "book" }] }]],
      ]),
    };
    expect(grantedByFeature(book, pickedFor("Magical Secrets", bard.class_, 10))).toBe(false);
  });
});

describe("a homebrew feature that picks spells", () => {
  const { definition } = characterRecord("1", "Vex");
  const feat = { name: "Gift", source: "HB" };
  const gift = { origin: "feat" as const, feature: feat, picks: [{ count: 2, from: "Druid" }] };
  const lore = {
    origin: "class" as const,
    feature: { name: "Lore", source: "HB", className: "Warden", classSource: "HB", level: 2 },
    picks: [{ count: 1, from: "book" }],
  };

  it("owes its picks after the catalog features', counting the spells picked for it", () => {
    const made = { ref: { name: "Mage Hand", source: "PHB" }, name: "Mage Hand", prepared: true };
    const rows = featurePickRows(
      definition,
      [{ ...made, pickedFor: { kind: "feat", ref: feat } }],
      [gift, lore],
    ).filter(({ feature }) => feature.source === "HB");

    expect(rows.map(({ feature, picked }) => [feature.name, picked.length])).toEqual([
      ["Gift", 1],
      ["Lore", 0],
    ]);
    expect(rows[0]?.pickedFor).toEqual({ kind: "feat", ref: feat });
    expect(rows[1]?.pickedFor).toMatchObject({ kind: "classFeature", class: { source: "HB" } });
  });

  it("is granted a spell only where a class feature picks outside the spellbook", () => {
    const grantor = (feature: typeof lore.feature) => ({
      kind: "classFeature" as const,
      ref: { name: feature.name, source: feature.source },
      class: { name: feature.className, source: feature.classSource },
      level: feature.level,
    });
    const open = { ...lore, picks: [{ count: 1, from: "any" }] };
    expect(grantedByFeature(definition, grantor(lore.feature), [lore])).toBe(false);
    expect(grantedByFeature(definition, grantor(lore.feature), [open])).toBe(true);
    expect(grantedByFeature(definition, grantor(lore.feature), [])).toBe(false);
  });
});
