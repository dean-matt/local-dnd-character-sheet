import type { FeatRecord } from "@dnd/catalog";
import { type CharacterDefinition, type EditionPick, editionPickKey } from "@dnd/character";
import { describe, expect, it } from "vitest";
import { backgroundFeatState, withChoice } from "./editionChoices.ts";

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

describe("backgroundFeatState", () => {
  const moved = (feats: CharacterDefinition["feats"]) =>
    ({ background: ref("Haunted One", "RHW"), feats }) as unknown as CharacterDefinition;
  const offers = { options: [feat("Survivor", "RHW"), feat("Alert")], fixed: false };

  it("asks where the only feat held from a background is one the new background does not offer", () => {
    const held = moved([
      { ref: ref("Tough"), grantedBy: { kind: "background", ref: ref("Haunted One", "RHW") } },
    ]);
    expect(backgroundFeatState(held, offers, undefined).needed).toBe(true);
  });

  it("drops a chosen feat the background no longer offers, and keeps an offered one", () => {
    expect(backgroundFeatState(moved([]), offers, feat("Lucky"))).toEqual({
      chosen: undefined,
      needed: true,
    });
    expect(backgroundFeatState(moved([]), offers, feat("Alert"))).toEqual({
      chosen: feat("Alert"),
      needed: false,
    });
  });
});
