import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { isConsumable, itemEffect } from "@dnd/catalog";
import { consumableEffect } from "@dnd/character";
import { describe, expect, it } from "vitest";

const ITEMS = join(import.meta.dirname, "../../../../../vendor/5etools/data/items.json");

type Row = { name: string; source: string; type?: string; entries?: unknown };

const HEALS_OR_GRANTS = /regains?\b[^.]{0,80}hit points|temporary hit points/i;

const healing = () =>
  existsSync(ITEMS)
    ? (JSON.parse(readFileSync(ITEMS, "utf8")).item as Row[]).filter(
        (row) => isConsumable(row.type) && HEALS_OR_GRANTS.test(JSON.stringify(row.entries ?? [])),
      )
    : [];

describe("itemEffect", () => {
  it("reads the dice of a healing potion, spaces removed", () => {
    expect(itemEffect({ entries: ["You regain {@dice 2d4 + 2} hit points."] }, "heal")).toEqual({
      kind: "heal",
      amount: "2d4+2",
    });
  });

  it("reads a drinker's regained points across a linked term", () => {
    expect(
      itemEffect(
        { entries: ["The creature regains {@dice 2d4 + 2} {@variantrule Hit Points|XPHB}."] },
        "heal",
      )?.amount,
    ).toBe("2d4+2");
  });

  it("reads a flat temporary hit point amount, tagged or plain", () => {
    expect(itemEffect({ entries: ["you gain 10 temporary hit points"] }, "tempHp")?.amount).toBe(
      "10",
    );
    expect(
      itemEffect({ entries: ["you gain 10 {@variantrule Temporary Hit Points|XPHB}"] }, "tempHp")
        ?.amount,
    ).toBe("10");
  });

  it("reads nothing from text with no amount", () => {
    expect(itemEffect({ entries: ["You feel better."] }, "heal")).toBeNull();
  });
});

describe.skipIf(!existsSync(ITEMS))(
  "every healing and temporary hit point consumable in vendor/",
  () => {
    it("has a recorded effect", () => {
      const missing = healing()
        .filter((row) => consumableEffect(row) === undefined)
        .map(({ name, source }) => `${name} ${source}`);
      expect(missing).toEqual([]);
    });

    it("reads an amount for each one recorded as applied", () => {
      const unread = healing()
        .filter((row) => {
          const effect = consumableEffect(row);
          return (effect === "heal" || effect === "tempHp") && !itemEffect(row, effect);
        })
        .map(({ name, source }) => `${name} ${source}`);
      expect(unread).toEqual([]);
    });
  },
);
