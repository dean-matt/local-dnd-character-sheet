import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { spellEffect } from "@dnd/character";
import { describe, expect, it } from "vitest";
import { healingFacts, tempHpFacts } from "./character-spells.ts";

const SPELLS = join(import.meta.dirname, "../../../../../vendor/5etools/data/spells");

type Row = { name: string; source: string; miscTags?: string[] } & Record<string, unknown>;

const tagged = (tag: string) =>
  existsSync(SPELLS)
    ? readdirSync(SPELLS)
        .filter((file) => /^spells-.*\.json$/.test(file))
        .flatMap((file) => JSON.parse(readFileSync(join(SPELLS, file), "utf8")).spell as Row[])
        .filter(({ miscTags }) => miscTags?.includes(tag))
    : [];

describe("tempHpFacts", () => {
  it("reads a dice amount and its per-slot-level step", () => {
    expect(
      tempHpFacts({
        miscTags: ["THP"],
        entries: ["you gain {@dice 1d4 + 4} temporary hit points for the duration."],
        entriesHigherLevel: [
          { entries: ["you gain 5 additional temporary hit points for each slot level"] },
        ],
      }),
    ).toEqual({ tempHpDice: "1d4+4", tempHpUpcast: "5" });
  });

  it("reads a flat amount and the step a shared increase names", () => {
    expect(
      tempHpFacts({
        miscTags: ["THP"],
        entries: ["You gain 5 {@variantrule Temporary Hit Points|XPHB}."],
        entriesHigherLevel: [
          {
            entries: [
              "The {@variantrule Temporary Hit Points|XPHB} and the Cold damage both increase by 5 for each level.",
            ],
          },
        ],
      }),
    ).toEqual({ tempHpDice: "5", tempHpUpcast: "5" });
  });

  it("reads nothing from a spell not tagged as granting them", () => {
    expect(tempHpFacts({ entries: ["you gain 5 temporary hit points"] })).toEqual({});
  });
});

describe.skipIf(!existsSync(SPELLS))(
  "every healing and temporary hit point spell in vendor/",
  () => {
    it("has a recorded effect", () => {
      const missing = [...tagged("HL"), ...tagged("THP")]
        .filter((spell) => spellEffect(spell) === undefined)
        .map(({ name, source }) => `${name} ${source}`);
      expect(missing).toEqual([]);
    });

    it("reads an amount for each spell recorded as applied", () => {
      const unread = [...tagged("HL"), ...tagged("THP")]
        .filter((spell) => {
          const effect = spellEffect(spell);
          if (effect === "heal") return !("healingDice" in healingFacts(spell));
          return effect === "tempHp" && !("tempHpDice" in tempHpFacts(spell));
        })
        .map(({ name, source }) => `${name} ${source}`);
      expect(unread).toEqual([]);
    });
  },
);
