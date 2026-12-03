import { characterDefinitionSchema } from "@dnd/character";
import { describe, expect, it } from "vitest";
import { NO_GRANTS } from "../../../lib/proficiencyGrants.ts";
import { withEditionGrants } from "./editionGrants.ts";

const xphb = (name: string) => ({ name, source: "XPHB" });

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
});
