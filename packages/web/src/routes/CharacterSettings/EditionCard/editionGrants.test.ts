import type { FeatRecord } from "@dnd/catalog";
import { characterDefinitionSchema } from "@dnd/character";
import { describe, expect, it } from "vitest";
import { NO_GRANTS } from "../../../lib/proficiencyGrants.ts";
import { withEditionGrants } from "./editionGrants.ts";

const xphb = (name: string) => ({ name, source: "XPHB" });
const NONE = { grantor: undefined, offers: undefined };
const SOLDIER = { kind: "background" as const, ref: xphb("Soldier") };
const ELF = { kind: "race" as const, ref: xphb("Elf") };

const moved = characterDefinitionSchema.parse({
  name: "Tamsin",
  edition: "one",
  levels: [{ class: xphb("Fighter") }],
  race: xphb("Elf"),
  background: xphb("Soldier"),
  abilityScores: { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 },
  abilityIncreases: [
    { ability: "dex", amount: 2, grantedBy: "race" },
    { ability: "str", amount: 2, grantedBy: "feat", level: 4 },
  ],
  proficiencies: {
    savingThrows: ["str", "con"],
    skills: [
      { ref: xphb("Athletics"), level: "expertise" },
      { ref: xphb("Perception"), level: "proficient" },
      { ref: xphb("Arcana"), level: "proficient" },
    ],
    armor: [],
    weapons: [],
    tools: [],
    languages: [],
  },
  inventory: [],
  spells: [{ ref: xphb("Fire Bolt") }, { ref: xphb("Light") }],
});

describe("withEditionGrants", () => {
  it("takes back what only the old rows granted and lands what the new ones grant", () => {
    const next = withEditionGrants(moved, {
      before: {
        ...NO_GRANTS,
        savingThrows: ["str", "con"],
        skills: [
          { ref: xphb("Athletics"), level: "proficient" },
          { ref: xphb("Perception"), level: "proficient" },
        ],
      },
      after: {
        ...NO_GRANTS,
        savingThrows: ["str", "con"],
        skills: [
          { ref: xphb("Athletics"), level: "proficient" },
          { ref: xphb("Intimidation"), level: "proficient" },
        ],
      },
      increases: [{ ability: "con", amount: 1, grantedBy: "background" }],
      spells: [xphb("Light")],
      feats: { background: NONE, race: NONE },
    });

    expect(next.proficiencies.savingThrows).toEqual(["str", "con"]);
    expect(next.proficiencies.skills).toEqual([
      { ref: xphb("Athletics"), level: "expertise" },
      { ref: xphb("Arcana"), level: "proficient" },
      { ref: xphb("Intimidation"), level: "proficient" },
    ]);
    expect(next.abilityIncreases).toEqual([
      { ability: "str", amount: 2, grantedBy: "feat", level: 4 },
      { ability: "con", amount: 1, grantedBy: "background" },
    ]);
    expect(next.spells).toEqual([
      { ref: xphb("Fire Bolt"), prepared: false },
      { ref: xphb("Light"), prepared: true, granted: true },
    ]);
  });

  const feat = (name: string, source = "XPHB"): FeatRecord => ({
    name,
    source,
    edition: "one",
    json: { name, source },
  });
  const grants = { before: NO_GRANTS, after: NO_GRANTS, increases: [], spells: [] };

  it("swaps the old background's feat for the new one's and drops a race feat the new race lacks", () => {
    const held = {
      ...moved,
      feats: [
        { ref: xphb("Alert"), grantedBy: { kind: "background" as const, ref: xphb("Sage") } },
        { ref: xphb("Skilled"), grantedBy: { kind: "race" as const, ref: xphb("Elf") } },
        {
          ref: xphb("Tough"),
          grantedBy: { kind: "class" as const, ref: xphb("Fighter") },
          level: 4,
        },
      ],
    };
    const next = withEditionGrants(held, {
      ...grants,
      feats: {
        background: {
          grantor: SOLDIER,
          offers: { options: [feat("Savage Attacker")], fixed: true },
        },
        race: { grantor: ELF, offers: { options: [], fixed: false } },
      },
    });
    expect(next.feats).toEqual([
      { ref: xphb("Tough"), grantedBy: { kind: "class", ref: xphb("Fighter") }, level: 4 },
      { ref: xphb("Savage Attacker"), grantedBy: { kind: "background", ref: xphb("Soldier") } },
    ]);
  });

  it("drops the background feat a classic background offers none of, and lands a chosen one", () => {
    const held = {
      ...moved,
      feats: [
        { ref: xphb("Alert"), grantedBy: { kind: "background" as const, ref: xphb("Soldier") } },
      ],
    };
    expect(
      withEditionGrants(held, {
        ...grants,
        feats: {
          background: { grantor: SOLDIER, offers: { options: [], fixed: false } },
          race: NONE,
        },
      }).feats,
    ).toEqual([]);
    expect(
      withEditionGrants(held, {
        ...grants,
        feats: {
          background: {
            grantor: SOLDIER,
            offers: { options: [feat("Lucky"), feat("Tough")], fixed: false },
            chosen: feat("Lucky"),
          },
          race: NONE,
        },
      }).feats,
    ).toEqual([{ ref: xphb("Lucky"), grantedBy: { kind: "background", ref: xphb("Soldier") } }]);
  });

  it("lands the spell list a background names for its fixed feat", () => {
    const initiate = { ...feat("Magic Initiate"), block: 2, list: "Wizard Spells" };
    const next = withEditionGrants(moved, {
      ...grants,
      feats: {
        background: { grantor: SOLDIER, offers: { options: [initiate], fixed: true } },
        race: NONE,
      },
    });
    expect(next.spellBlocks).toEqual([
      { grantor: { kind: "feat", ref: xphb("Magic Initiate") }, block: 2 },
    ]);
  });

  it("lands the feat a new race offers and takes back one the old race granted", () => {
    const human = { kind: "race" as const, ref: xphb("Human") };
    const held = {
      ...moved,
      race: xphb("Human"),
      feats: [
        {
          ref: xphb("Tough"),
          grantedBy: { kind: "race" as const, ref: { name: "Human", source: "PHB" } },
        },
      ],
    };
    const offers = { options: [feat("Alert"), feat("Lucky")], fixed: false };
    expect(
      withEditionGrants(held, {
        ...grants,
        feats: { background: NONE, race: { grantor: human, offers, chosen: feat("Alert") } },
      }).feats,
    ).toEqual([{ ref: xphb("Alert"), grantedBy: human }]);
    expect(
      withEditionGrants(held, {
        ...grants,
        feats: {
          background: NONE,
          race: { grantor: human, offers: { options: [], fixed: false } },
        },
      }).feats,
    ).toEqual([]);
  });
});
