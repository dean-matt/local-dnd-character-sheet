import { describe, expect, it } from "vitest";
import { startableFeatures } from "./heldFeatures.ts";
import {
  type CharacterState,
  characterStateSchema,
  concentrationEnded,
  defaultCharacterState,
  effectEnded,
  effectRoundsLeft,
  encounterEnded,
  itemActivated,
  itemActivation,
  itemChargesSpent,
  itemEffectRecorded,
  itemUsesKey,
  restedState,
  slotSpent,
  spellCast,
  spellCastOptions,
} from "./index.ts";

const state = defaultCharacterState();
const GEM = { name: "Gem of Seeing", source: "DMG" };
const ARMOR = { name: "Armor of Invulnerability", source: "DMG" };
const POTION = { name: "Potion of Fire Resistance", source: "DMG" };
const entry = (id = "gem", ids: string[] = [id], chargesMax: number | null = 3) => ({
  id,
  ids: new Set(ids),
  chargesMax,
  equipped: true,
  attuned: true,
});

describe("itemActivation", () => {
  it("records an item in each book that prints it, and none for an unrecorded one or a bare name", () => {
    expect(itemActivation({ name: "Gem of Seeing", source: "XDMG" })?.charges).toBe(1);
    expect(itemActivation({ name: "Gem of Seeing", source: "HB" })).toBeUndefined();
    expect(itemActivation({ name: "Gem of Seeing" })).toBeUndefined();
  });

  it("marks an item whose effect the table applies as recorded, and an unmarked one not", () => {
    expect(itemEffectRecorded({ name: "Potion of Invisibility", source: "DMG" })).toBe(true);
    expect(itemActivation({ name: "Potion of Invisibility", source: "DMG" })).toBeUndefined();
    expect(itemEffectRecorded({ name: "Mystery Draught", source: "DMG" })).toBe(false);
  });
});

describe("the Mythallar Cloak", () => {
  it("is worn and attuned, flies at 30 feet for a minute and spends its one charge", () => {
    expect(itemActivation({ name: "Mythallar Cloak", source: "NF" })).toMatchObject({
      worn: true,
      attunes: true,
      charges: 1,
      mechanics: [{ kind: "speed", fly: 30 }],
    });
  });
});

describe("itemActivated", () => {
  it("starts the effect and spends the charge in the one state", () => {
    const after = itemActivated(state, GEM, entry());
    expect(after.activeEffects).toEqual([{ name: "Gem of Seeing", item: GEM }]);
    expect(itemChargesSpent(after, "gem", 3)).toBe(1);
  });

  it("records the encounter round it began in", () => {
    const after = itemActivated(
      { ...state, encounter: { round: 2, initiative: null } },
      GEM,
      entry(),
    );
    expect(after.activeEffects).toEqual([{ name: "Gem of Seeing", item: GEM, round: 2 }]);
  });

  it("refuses a use the item cannot pay, changing nothing", () => {
    const spent = itemActivated(
      itemActivated(itemActivated(state, GEM, entry()), GEM, entry()),
      GEM,
      entry(),
    );
    expect(itemChargesSpent(spent, "gem", 3)).toBe(3);
    expect(() => itemActivated(spent, GEM, entry())).toThrow("too few charges");
    expect(() => itemActivated(state, GEM, entry("gem", ["gem"], null))).toThrow(
      "counts no charges",
    );
    expect(() => itemActivated(state, { name: "Gem of Seeing" } as never, entry())).toThrow(
      RangeError,
    );
  });

  it("counts a once-a-day use until a long rest returns it", () => {
    const used = itemActivated(state, ARMOR, entry("armor"));
    expect(() => itemActivated(used, ARMOR, entry("armor"))).toThrow("no use left");
    const key = itemUsesKey(ARMOR);
    const rested = restedState(
      { edition: "one", houseRules: {}, inventory: [], overrides: {} },
      {
        hitDice: [],
        spellSlots: [],
        pactSlots: null,
        classResources: [],
        hitPointMaximum: { computed: 10, manual: null, terms: [] },
        hitPointMaximumKeptBy: null,
        startableFeatures: [],
      },
      used,
      "long",
      undefined,
      [{ key, reset: "long" }],
    );
    expect(rested.featureUses).toEqual([]);
  });

  it("sums the rounds a budgeted effect runs across its activations until none are left", () => {
    const BOOTS = { name: "Boots of Speed", source: "DMG" };
    const worn = entry("boots", ["boots"], null);
    const at = (round: number, from: CharacterState) => ({
      ...from,
      encounter: { round, initiative: null },
    });
    const first = itemActivated(at(1, state), BOOTS, worn);
    expect(first.featureUses).toEqual([]);
    expect(effectRoundsLeft(at(31, first), "Boots of Speed", 100)).toBe(70);
    const ended = effectEnded(at(31, first), "Boots of Speed");
    expect(ended.featureUses).toEqual([{ key: itemUsesKey(BOOTS), expended: 30 }]);
    const second = itemActivated(at(40, ended), BOOTS, worn);
    expect(effectRoundsLeft(at(40, second), "Boots of Speed", 100)).toBe(70);
    expect(effectRoundsLeft(at(110, second), "Boots of Speed", 100)).toBe(0);
    const spentUp = effectEnded(at(110, second), "Boots of Speed");
    expect(spentUp.featureUses).toEqual([{ key: itemUsesKey(BOOTS), expended: 100 }]);
    expect(() => itemActivated(spentUp, BOOTS, worn)).toThrow("no use left");
  });

  it("charges a budgeted effect's rounds when its encounter ends", () => {
    const BOOTS = { name: "Boots of Speed", source: "DMG" };
    const running = itemActivated(
      { ...state, encounter: { round: 2, initiative: null } },
      BOOTS,
      entry("boots", ["boots"], null),
    );
    const after = encounterEnded({ ...running, encounter: { round: 7, initiative: null } });
    expect(after.featureUses).toEqual([{ key: itemUsesKey(BOOTS), expended: 5 }]);
  });

  it("keeps the rounds a short rest charges to a budgeted effect, and re-activation respects them", () => {
    const BOOTS = { name: "Boots of Speed", source: "DMG" };
    const worn = entry("boots", ["boots"], null);
    const at = (round: number, from: CharacterState) => ({
      ...from,
      encounter: { round, initiative: null },
    });
    const running = itemActivated(at(1, state), BOOTS, worn);
    const rested = restedState(
      { edition: "one", houseRules: {}, inventory: [], overrides: {} },
      {
        hitDice: [],
        spellSlots: [],
        pactSlots: null,
        classResources: [],
        hitPointMaximum: { computed: 10, manual: null, terms: [] },
        hitPointMaximumKeptBy: null,
        startableFeatures: [{ ...BOOTS, endsOn: [], blockedBy: null }],
      },
      at(31, running),
      "short",
    );
    expect(rested.activeEffects).toEqual([]);
    expect(rested.featureUses).toEqual([{ key: itemUsesKey(BOOTS), expended: 30 }]);
    const again = itemActivated(at(40, rested), BOOTS, worn);
    expect(effectRoundsLeft(at(40, again), "Boots of Speed", 100)).toBe(70);
  });

  it("refuses a worn item that is not equipped or not attuned, changing nothing", () => {
    expect(() => itemActivated(state, ARMOR, { ...entry("armor"), equipped: false })).toThrow(
      "not worn",
    );
    expect(() => itemActivated(state, ARMOR, { ...entry("armor"), attuned: false })).toThrow(
      "not worn",
    );
    const powered = { name: "Powered Armor", source: "QftIS" };
    expect(
      itemActivated(state, powered, { ...entry("p", ["p"], 24), attuned: false }),
    ).toBeDefined();
  });

  it("prints the XDMG armor's immunity to every physical type and the DMG's to nonmagical", () => {
    const immune = (source: string) =>
      itemActivation({ name: "Armor of Invulnerability", source })?.mechanics;
    expect(immune("XDMG")).toEqual([
      { kind: "defense", immune: ["bludgeoning", "piercing", "slashing"] },
    ]);
    expect(immune("DMG")).toEqual([
      {
        kind: "defense",
        immune: ["nonmagical bludgeoning", "nonmagical piercing", "nonmagical slashing"],
      },
    ]);
  });

  it("restarts an effect already running rather than holding two", () => {
    const again = itemActivated(
      itemActivated(state, POTION, entry("p", ["p"], null)),
      POTION,
      entry("p", ["p"], null),
    );
    expect(again.activeEffects).toHaveLength(1);
  });
});

describe("an item's running effect", () => {
  it("is stored and read back with the item that started it", () => {
    const after = itemActivated(state, POTION, entry("p", ["p"], null));
    expect(characterStateSchema.parse(JSON.parse(JSON.stringify(after))).activeEffects).toEqual([
      { name: POTION.name, item: POTION },
    ]);
  });

  it("is the player's to end, outlasts concentration and counts its rounds as a startable effect", () => {
    const after = itemActivated(state, POTION, entry("p", ["p"], null));
    expect(effectEnded(after, POTION.name).activeEffects).toEqual([]);
    expect(concentrationEnded(after).activeEffects).toHaveLength(1);
    const startable = startableFeatures({
      cast: [{ name: POTION.name, item: POTION }],
      feats: [],
      optionalFeatures: [],
      race: { name: "Human", source: "XPHB" },
      levels: [],
    } as never);
    expect(startable).toEqual([{ name: POTION.name, source: "DMG", endsOn: [], rounds: 600 }]);
  });
});

describe("a potion that grants a spell's effect", () => {
  const SPEED = { name: "Potion of Speed", source: "DMG" };

  it("leaves the spell's lethargy when it ends, in the book that prints it", () => {
    const running = itemActivated(state, SPEED, entry("p", ["p"], null));
    expect(effectEnded(running, SPEED.name).customConditions).toEqual([
      "Haste lethargy: can't move or act until after its next turn",
    ]);
  });

  it("leaves none in the book that spares the drinker", () => {
    const spared = { name: "Potion of Speed", source: "XDMG" };
    const running = itemActivated(state, spared, entry("p", ["p"], null));
    expect(effectEnded(running, spared.name).customConditions).toEqual([]);
  });
});

describe("casting a spell from an item", () => {
  const sheet = { hitDice: [], spellSlots: [], pactSlots: null, classResources: [] };
  const fireball = {
    level: 3,
    ritual: false,
    itemCasts: [
      {
        item: "Wand of Fireballs",
        entry: 2,
        id: "wand",
        level: 3,
        dc: 15,
        spend: { kind: "charges" as const, cost: 1, max: 7 },
      },
    ],
  };
  const options = (from: CharacterState = state) => spellCastOptions(fireball, sheet, from);

  it("offers the cast first, at the item's level and DC, with the charges left", () => {
    expect(options()[0]).toEqual({
      via: "item",
      level: 3,
      left: 7,
      item: {
        entry: 2,
        name: "Wand of Fireballs",
        id: "wand",
        dc: 15,
        charges: { cost: 1, max: 7 },
      },
    });
    expect(options({ ...state, itemCharges: [{ id: "wand", expended: 4 }] })[0]?.left).toBe(3);
  });

  it("offers an item's cast of a cantrip ahead of the free cast", () => {
    const options = spellCastOptions(
      {
        level: 0,
        ritual: false,
        itemCasts: [{ item: "Rod", entry: 0, level: 0, spend: { kind: "free" as const } }],
      },
      sheet,
      state,
    );
    expect(options.map(({ via }) => via)).toEqual(["item", "cantrip"]);
  });

  it("offers a level more for each extra charge the item lets a cast take", () => {
    const raised = spellCastOptions(
      {
        ...fireball,
        itemCasts: [
          {
            item: "Wand of Fireballs",
            entry: 2,
            id: "wand",
            level: 3,
            spend: { kind: "charges", cost: 1, max: 7, extra: 2 },
          },
        ],
      },
      sheet,
      state,
    );
    expect(raised.slice(0, 3).map(({ level, item }) => [level, item?.charges?.cost])).toEqual([
      [3, 1],
      [4, 2],
      [5, 3],
    ]);
  });

  it("spends the item's charges and no slot, in the state the spell's effect starts in", () => {
    const [option] = options();
    if (!option) throw new Error("no option");
    const { state: after } = spellCast(sheet, state, {
      spell: { name: "Fireball", source: "XPHB" },
      option,
      spend: true,
      concentrate: false,
    });
    expect(after.itemCharges).toEqual([{ id: "wand", expended: 1 }]);
    expect(after.spellSlots).toEqual([]);
    expect(() =>
      slotSpent(sheet, { ...state, itemCharges: [{ id: "wand", expended: 7 }] }, option),
    ).toThrow("too few charges");
  });

  it("counts a daily cast against its key, and spends nothing for a free one", () => {
    const daily = spellCastOptions(
      {
        level: 5,
        ritual: false,
        itemCasts: [
          {
            item: "Cape",
            entry: 0,
            level: 5,
            spend: { kind: "uses" as const, key: "Cape|daily|1", count: 1 },
          },
          { item: "Boots", entry: 1, level: 5, spend: { kind: "free" as const } },
        ],
      },
      sheet,
      state,
    );
    expect(daily.map(({ via, left }) => [via, left])).toEqual([
      ["item", 1],
      ["item", null],
    ]);
    const [cape, boots] = daily;
    if (!cape || !boots) throw new Error("no options");
    const used = slotSpent(sheet, state, cape);
    expect(used.featureUses).toEqual([{ key: "Cape|daily|1", expended: 1 }]);
    expect(() => slotSpent(sheet, used, cape)).toThrow("no cast left");
    expect(slotSpent(sheet, state, boots)).toBe(state);
  });
});
