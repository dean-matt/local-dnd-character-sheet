import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { itemEffectOnUser } from "@dnd/catalog";
import {
  FEATURE_MECHANICS,
  ITEM_ACTIVATION_NAMES,
  ITEMS_WITH_EFFECTS,
  itemActivation,
  itemEffectRecorded,
  ONGOING_EFFECT_NAMES,
} from "@dnd/character";
import { describe, expect, it } from "vitest";

const ITEMS = join(import.meta.dirname, "../../../../../vendor/5etools/data/items.json");

type Row = { name: string; source: string; entries?: unknown; attachedSpells?: unknown };

const rows = () =>
  existsSync(ITEMS) ? (JSON.parse(readFileSync(ITEMS, "utf8")).item as Row[]) : [];

describe("itemEffectOnUser", () => {
  it("reads a sentence naming a duration, the user and something gained", () => {
    expect(
      itemEffectOnUser({
        entries: [
          "When you drink this potion, you gain {@variantrule Resistance|XPHB} for 1 hour.",
        ],
      }),
    ).toBe(true);
  });

  it("reads an effect worded without a gain, a recipient, or one that carries on from the sentence before", () => {
    const flagged = (text: string) => itemEffectOnUser({ entries: [text] });
    expect(flagged("For the next minute, you can move through a space 1 inch wide.")).toBe(true);
    expect(flagged("The recipient gains a flying speed of 30 feet for 1d4 hours.")).toBe(true);
    expect(flagged("You drink it and take on a new look. This effect lasts 10 minutes.")).toBe(
      true,
    );
    expect(flagged("This effect lasts 10 minutes.")).toBe(false);
  });

  it("leaves out time spent and a wait on the use that grants nothing", () => {
    const flagged = (text: string) => itemEffectOnUser({ entries: [text] });
    expect(flagged("You can't use this action again until the next dawn.")).toBe(false);
    expect(flagged("Working for 1 hour, you can dig a hole.")).toBe(false);
    expect(flagged("On a hit, the target is stunned until the end of your next turn.")).toBe(false);
  });

  it("leaves out an effect forced on another creature, a wait to use again and an item that casts a spell", () => {
    const poison = "A creature must succeed on a DC 13 saving throw or be poisoned for 1 hour.";
    expect(itemEffectOnUser({ entries: [poison] })).toBe(false);
    expect(
      itemEffectOnUser({
        entries: ["You gain advantage. It can't be used again until the next dawn."],
      }),
    ).toBe(false);
    expect(
      itemEffectOnUser({
        entries: ["You gain the effect of haste for 1 minute."],
        attachedSpells: ["haste"],
      }),
    ).toBe(false);
  });
});

describe.skipIf(!existsSync(ITEMS))("every item in vendor/", () => {
  it("that prints an effect lasting on its user has an activation or the narrative mark", () => {
    const missing = rows()
      .filter((row) => itemEffectOnUser(row) && !itemEffectRecorded(row))
      .map(({ name, source }) => `${name} ${source}`);
    expect(missing).toEqual([]);
  });

  it("that records an activation or the narrative mark is in the catalog", () => {
    const held = new Set(rows().map(({ name, source }) => `${name}|${source}`));
    const absent = ITEMS_WITH_EFFECTS.filter(
      ([name, source]) => !held.has(`${name}|${source}`),
    ).map(([name, source]) => `${name} ${source}`);
    expect(absent).toEqual([]);
  });

  it("that records an activation keeps its name, so the running effect finds it again", () => {
    const lost = ITEMS_WITH_EFFECTS.filter(
      ([name, source]) =>
        itemActivation({ name, source }) && itemActivation({ name, source })?.name !== name,
    );
    expect(lost).toEqual([]);
  });
});

describe("the activations an item records", () => {
  it("share no name with a feature or a spell's effect, whose effect the same name would start", () => {
    const taken = new Set([
      ...FEATURE_MECHANICS.map(({ ref }) => ref.name),
      ...ONGOING_EFFECT_NAMES,
    ]);
    expect(ITEM_ACTIVATION_NAMES.filter((name) => taken.has(name))).toEqual([]);
  });
});
