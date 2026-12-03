import type { FeatRecord } from "@dnd/catalog";
import { type CharacterDefinition, type EditionPick, editionPickKey } from "@dnd/character";
import { describe, expect, it } from "vitest";
import { originFeatState, originGrantor, withChoice } from "./editionChoices.ts";

const ref = (name: string, source = "XPHB") => ({ name, source });
const feat = (name: string, source = "XPHB"): FeatRecord => ({
  name,
  source,
  edition: "one",
  json: { name, source },
});

describe("withChoice", () => {
  const fighter: EditionPick = { type: "class", ref: ref("Fighter", "PHB") };
  const champion: EditionPick = {
    type: "subclass",
    ref: ref("Champion", "PHB"),
    parent: "Fighter",
  };
  const sword: EditionPick = { type: "item", ref: ref("Longsword", "PHB") };
  const elf: EditionPick = { type: "race", ref: ref("Elf", "PHB") };
  const decisions = {
    choices: new Map([
      [editionPickKey(champion), ref("Berserker")],
      [editionPickKey(sword), null],
    ]),
    placed: {},
    subrace: ref("High", "PHB"),
    feats: {},
    featureChoices: [],
    masteries: [],
  };

  it("drops the subclass chosen under a class whose choice changes, and nothing else", () => {
    const next = withChoice(decisions, fighter, ref("Barbarian"));
    expect([...next.choices.keys()]).toEqual([editionPickKey(sword), editionPickKey(fighter)]);
    expect(next.subrace).toEqual(ref("High", "PHB"));
    expect(withChoice(decisions, sword, undefined).choices.size).toBe(1);
  });

  it("drops the subrace taken for a race whose choice changes", () => {
    expect(withChoice(decisions, elf, ref("Dwarf"))).not.toHaveProperty("subrace");
  });
});

describe("originFeatState", () => {
  const moved = (feats: CharacterDefinition["feats"]) =>
    ({ background: ref("Haunted One", "RHW"), feats }) as unknown as CharacterDefinition;
  const offers = { options: [feat("Survivor", "RHW"), feat("Alert")], fixed: false };

  it("asks where the only feat held from a background is one the new background does not offer", () => {
    const held = moved([
      { ref: ref("Tough"), grantedBy: { kind: "background", ref: ref("Haunted One", "RHW") } },
    ]);
    expect(originFeatState(held, "background", offers, undefined).needed).toBe(true);
  });

  it("drops a chosen feat the background no longer offers, and keeps an offered one", () => {
    expect(originFeatState(moved([]), "background", offers, feat("Lucky"))).toMatchObject({
      chosen: undefined,
      needed: true,
    });
    expect(originFeatState(moved([]), "background", offers, feat("Alert"))).toMatchObject({
      chosen: feat("Alert"),
      needed: false,
    });
  });

  const human = (feats: CharacterDefinition["feats"]) =>
    ({ race: ref("Human"), background: ref("Sage"), feats }) as unknown as CharacterDefinition;
  const origin = { options: [feat("Alert"), feat("Lucky")], fixed: false };

  it("asks for the feat a new race offers where it keeps none, and not where it grants none", () => {
    const stale = human([
      { ref: ref("Tough", "PHB"), grantedBy: { kind: "race", ref: ref("Human", "PHB") } },
    ]);
    expect(originFeatState(stale, "race", origin, undefined)).toMatchObject({
      grantor: { kind: "race", ref: ref("Human") },
      needed: true,
    });
    const held = human([{ ref: ref("Alert"), grantedBy: { kind: "race", ref: ref("Human") } }]);
    expect(originFeatState(held, "race", origin, undefined).needed).toBe(false);
    expect(originFeatState(stale, "race", { options: [], fixed: false }, undefined).needed).toBe(
      false,
    );
  });
});

describe("originGrantor", () => {
  it("names a catalog subrace, which holds its race's grants, over the race", () => {
    const variant = {
      race: ref("Human", "PHB"),
      subrace: ref("Variant", "PHB"),
      background: ref("Sage", "PHB"),
    } as unknown as CharacterDefinition;
    expect(originGrantor(variant, "race")).toEqual({
      kind: "subrace",
      ref: ref("Variant", "PHB"),
      race: ref("Human", "PHB"),
    });
    expect(originGrantor(variant, "background")).toEqual({
      kind: "background",
      ref: ref("Sage", "PHB"),
    });
  });
});
