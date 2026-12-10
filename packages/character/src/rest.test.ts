import { describe, expect, it } from "vitest";
import { defaultCharacterState, longRestHitDicePick, restedState, sheetState } from "./index.ts";

const total = (computed: number, manual: number | null = null) => ({ computed, manual, terms: [] });

const sheet = {
  hitDice: [
    { die: 10 as const, total: total(3) },
    { die: 6 as const, total: total(2, 3) },
  ],
  spellSlots: [{ level: 1, total: total(4) }],
  pactSlots: { level: 2, total: total(2) },
  classResources: [],
  hitPointMaximum: {
    computed: 30,
    manual: null,
    terms: [
      { label: "Hit dice", value: 25 },
      { label: "Aid", value: 5, reference: { derivedField: "temporaryModifier" } },
    ],
  },
  hitPointMaximumKeptBy: null,
  startableFeatures: [
    { name: "Bladesong", source: "TCE", endsOn: ["incapacitated" as const], blockedBy: null },
  ],
};

const BARBARIAN = { name: "Barbarian", source: "PHB" };
const MONK = { name: "Monk", source: "PHB" };

const rages = (maximum: number | null) => ({
  class: BARBARIAN,
  key: "rages",
  maximum: maximum === null ? null : total(maximum),
});

const superiorityDice = {
  name: "Superiority Dice",
  current: 1,
  maximum: 4,
  resetsOn: "short" as const,
};

const state = () => ({
  ...defaultCharacterState(),
  hitPoints: { current: 5, temporary: 2 },
  hitDice: [
    { die: 10 as const, total: 5, remaining: 4 },
    { die: 8 as const, total: 2, remaining: 0 },
  ],
  spellSlots: [
    { level: 1, total: 4, expended: 3 },
    { level: 3, total: 2, expended: 2 },
  ],
  pactSlots: { level: 1, total: 2, expended: 1 },
});

const tired = () => ({
  ...state(),
  hitDice: [
    { die: 10 as const, total: 3, remaining: 0 },
    { die: 6 as const, total: 3, remaining: 0 },
  ],
});

const classic = { edition: "classic" as const, houseRules: {}, inventory: [], overrides: {} };

describe("sheetState", () => {
  it("reads each shown pool's total from the derived block and caps what remains at it", () => {
    expect(sheetState(sheet, state()).hitDice).toEqual([
      { die: 10, total: 3, remaining: 3 },
      { die: 6, total: 3, remaining: 3 },
    ]);
  });
});

describe("sheetState's class resources", () => {
  it("holds each pool the derived block lists at its maximum, nothing spent where state holds none", () => {
    const read = sheetState(
      {
        ...sheet,
        classResources: [rages(3), { class: MONK, key: "ki_points", maximum: total(5, 6) }],
      },
      state(),
    );
    expect(read.classResources).toEqual([
      { class: BARBARIAN, key: "rages", maximum: 3, expended: 0 },
      { class: MONK, key: "ki_points", maximum: 6, expended: 0 },
    ]);
  });

  it("caps what was spent at a lowered maximum and never caps an unlimited pool", () => {
    const spent = {
      ...state(),
      classResources: [{ class: BARBARIAN, key: "rages", maximum: 5, expended: 4 }],
    };
    expect(sheetState({ ...sheet, classResources: [rages(3)] }, spent).classResources).toEqual([
      { class: BARBARIAN, key: "rages", maximum: 3, expended: 3 },
    ]);
    expect(sheetState({ ...sheet, classResources: [rages(null)] }, spent).classResources).toEqual([
      { class: BARBARIAN, key: "rages", maximum: null, expended: 4 },
    ]);
  });

  it("drops a pool the derived block no longer lists and keeps every counter the user added", () => {
    const spent = {
      ...state(),
      resources: [superiorityDice],
      classResources: [{ class: BARBARIAN, key: "rages", maximum: 2, expended: 1 }],
    };
    const read = sheetState(sheet, spent);
    expect(read.classResources).toEqual([]);
    expect(read.resources).toEqual([superiorityDice]);
  });
});

describe("restedState", () => {
  it("measures a long rest against the totals the sheet shows", () => {
    const after = restedState(classic, sheet, state(), "long");
    expect(after.hitDice).toEqual([
      { die: 10, total: 3, remaining: 3 },
      { die: 6, total: 3, remaining: 3 },
    ]);
    expect(after.spellSlots).toEqual([{ level: 1, total: 4, expended: 0 }]);
    expect(after.pactSlots).toEqual({ level: 2, total: 2, expended: 0 });
    expect(after.hitPoints).toEqual({ current: null, temporary: 0 });
  });

  it("leaves slots the sheet shows spent where a short rest does not reach", () => {
    const after = restedState(classic, sheet, state(), "short");
    expect(after.spellSlots).toEqual([{ level: 1, total: 4, expended: 3 }]);
    expect(after.hitPoints).toEqual({ current: 5, temporary: 2 });
  });

  it("returns the picked sizes on a classic long rest", () => {
    expect(longRestHitDicePick(classic, sheet, tired())).toEqual({
      allowed: 3,
      spent: [
        { die: 10, count: 3 },
        { die: 6, count: 3 },
      ],
    });
    expect(restedState(classic, sheet, tired(), "long", [10, 6]).hitDice).toEqual([
      { die: 10, total: 3, remaining: 1 },
      { die: 6, total: 3, remaining: 1 },
    ]);
  });

  it("keeps current hit points on a long rest under slow natural healing", () => {
    const slow = { ...classic, houseRules: { slowNaturalHealing: true } };
    expect(restedState(slow, sheet, tired(), "long", [10, 6, 6]).hitPoints.current).toBe(5);
    expect(restedState(classic, sheet, tired(), "long", [10, 6, 6]).hitPoints.current).toBeNull();
  });

  it("asks nothing under the house rule or in the 2024 rules", () => {
    const house = { ...classic, houseRules: { everyHitDieOnLongRest: true } };
    expect(longRestHitDicePick(house, sheet, tired())).toBeNull();
    expect(longRestHitDicePick({ ...classic, edition: "one" }, sheet, tired())).toBeNull();
    expect(
      restedState(house, sheet, tired(), "long").hitDice.map((pool) => pool.remaining),
    ).toEqual([3, 3]);
  });

  describe("class resource pools", () => {
    const pools = {
      ...sheet,
      classResources: [rages(3), { class: MONK, key: "ki_points", maximum: total(5) }],
    };
    const spent = {
      ...state(),
      classResources: [
        { class: BARBARIAN, key: "rages", maximum: 3, expended: 2 },
        { class: MONK, key: "ki_points", maximum: 5, expended: 3 },
      ],
    };
    const expended = (after: ReturnType<typeof restedState>) =>
      after.classResources.map((pool) => pool.expended);

    it("restores a short-rest pool on a short rest and leaves a long-rest pool spent", () => {
      expect(expended(restedState(classic, pools, spent, "short"))).toEqual([2, 0]);
    });

    it("restores short- and long-rest pools on a long rest", () => {
      expect(expended(restedState(classic, pools, spent, "long"))).toEqual([0, 0]);
    });

    it("restores a 2014 Cleric's and Paladin's Channel Divinity on a short rest", () => {
      for (const name of ["Cleric", "Paladin"]) {
        const cls = { name, source: "PHB" };
        const channel = {
          ...sheet,
          classResources: [{ class: cls, key: "channel_divinity", maximum: total(2) }],
        };
        const used = {
          ...state(),
          classResources: [{ class: cls, key: "channel_divinity", maximum: 2, expended: 2 }],
        };
        expect(expended(restedState(classic, channel, used, "short"))).toEqual([0]);
      }
    });

    it("restores the Superiority Dice a feature gives on a short rest", () => {
      const fighter = { name: "Fighter", source: "PHB" };
      const dice = {
        ...sheet,
        classResources: [
          { class: fighter, key: "superiority_dice", maximum: total(4), die: 8 as const },
        ],
      };
      const used = {
        ...state(),
        classResources: [{ class: fighter, key: "superiority_dice", maximum: 4, expended: 3 }],
      };
      expect(expended(restedState(classic, dice, used, "short"))).toEqual([0]);
    });

    it("restores a pool on the rest its edition names", () => {
      const wild = {
        ...sheet,
        classResources: [{ class: MONK, key: "second_wind", maximum: total(3) }],
      };
      const used = {
        ...state(),
        classResources: [{ class: MONK, key: "second_wind", maximum: 3, expended: 2 }],
      };
      expect(expended(restedState(classic, wild, used, "short"))).toEqual([0]);
      expect(expended(restedState({ ...classic, edition: "one" }, wild, used, "short"))).toEqual([
        1,
      ]);
    });

    describe("a homebrew pool", () => {
      const homebrew = (key: string, resetsOn: "short" | "long" | null) => ({
        sheet: {
          ...sheet,
          classResources: [{ class: MONK, key, maximum: total(3), resets: resetsOn }],
        },
        state: {
          ...state(),
          classResources: [{ class: MONK, key, maximum: 3, expended: 2 }],
        },
      });

      it.each([
        ["short", "short", 0],
        ["short", "long", 0],
        ["long", "short", 2],
        ["long", "long", 0],
        [null, "short", 2],
        [null, "long", 2],
      ] as const)("with resets %s, a %s rest leaves %s spent", (on, length, left) => {
        const { sheet: s, state: st } = homebrew("Ki", on);
        const reloaded = sheetState(s, st);
        expect(expended(restedState(classic, s, reloaded, length))).toEqual([left]);
      });

      it("takes only its stored cadence when named like a catalog pool", () => {
        const { sheet: s, state: st } = homebrew("rages", null);
        const one = { ...classic, edition: "one" as const };
        expect(expended(restedState(one, s, st, "short"))).toEqual([2]);
        expect(expended(restedState(one, s, st, "long"))).toEqual([2]);
      });
    });

    describe("a 2024 partial recharge", () => {
      const one = { ...classic, edition: "one" as const };
      const key = (name: string, expendedUses: number) => ({
        sheet: { ...sheet, classResources: [{ class: MONK, key: name, maximum: total(3) }] },
        state: {
          ...state(),
          classResources: [{ class: MONK, key: name, maximum: 3, expended: expendedUses }],
        },
      });

      it.each(["rages", "channel_divinity", "wild_shape", "second_wind"])(
        "%s regains one use on a short rest and all on a long rest",
        (name) => {
          const { sheet: s, state: st } = key(name, 3);
          expect(expended(restedState(one, s, st, "short"))).toEqual([2]);
          expect(expended(restedState(one, s, st, "long"))).toEqual([0]);
        },
      );

      it("regains none when no use is spent", () => {
        const { sheet: s, state: st } = key("rages", 0);
        expect(expended(restedState(one, s, st, "short"))).toEqual([0]);
      });

      it("leaves a classic rages pool spent on a short rest", () => {
        const { sheet: s, state: st } = key("rages", 3);
        expect(expended(restedState(classic, s, st, "short"))).toEqual([3]);
      });
    });
  });
});

describe("a rest ends a rage and a held feature's effect", () => {
  const raging = {
    ...defaultCharacterState(),
    activeEffects: [{ name: "Rage" }, { name: "Bladesong" }, { name: "Bless" }],
  };

  it.each(["short", "long"] as const)("on a %s rest, and leaves any other effect", (length) => {
    const definition = { edition: "one" as const, houseRules: {}, inventory: [], overrides: {} };
    expect(restedState(definition, sheet, raging, length).activeEffects).toEqual([
      { name: "Bless" },
    ]);
  });
});

describe("a rest and two effects of one name", () => {
  const race = { name: "Keen Senses", key: "trait|homebrew|r|Keen Senses" };
  const subrace = { name: "Keen Senses", key: "trait|homebrew|r|1|Keen Senses" };

  it("ends the held feature's effect and leaves its twin's", () => {
    const definition = { edition: "one" as const, houseRules: {}, inventory: [], overrides: {} };
    const held = {
      ...sheet,
      startableFeatures: [{ ...race, source: "HB", endsOn: [], blockedBy: null }],
    };
    const both = { ...defaultCharacterState(), activeEffects: [race, subrace] };
    expect(restedState(definition, held, both, "short").activeEffects).toEqual([subrace]);
  });
});

describe("a rest and concentration", () => {
  const concentrating = {
    ...defaultCharacterState(),
    concentration: { spell: { name: "Hex", source: "PHB" }, level: 1 },
  };

  it("ends on a long rest and holds through a short one", () => {
    const definition = { edition: "one" as const, houseRules: {}, inventory: [], overrides: {} };
    expect(restedState(definition, sheet, concentrating, "long").concentration).toBeNull();
    expect(restedState(definition, sheet, concentrating, "short").concentration).toEqual(
      concentrating.concentration,
    );
  });
});

describe("a rest and a companion's damage", () => {
  const hurt = {
    ...defaultCharacterState(),
    companionDamage: [
      { key: "defender", creature: { name: "Steel Defender", source: "TCE" }, damage: 4 },
    ],
  };

  it("clears on a long rest and holds through a short one", () => {
    const definition = { edition: "one" as const, houseRules: {}, inventory: [], overrides: {} };
    expect(restedState(definition, sheet, hurt, "long").companionDamage).toEqual([]);
    expect(restedState(definition, sheet, hurt, "short").companionDamage).toEqual(
      hurt.companionDamage,
    );
  });
});

describe("a rest and a reduction to the hit point maximum", () => {
  const definition = { edition: "one" as const, houseRules: {}, inventory: [], overrides: {} };
  const reduced = (clearsOnLongRest: boolean) => ({
    ...defaultCharacterState(),
    hitPointMaximumReduction: { amount: 5, clearsOnLongRest },
  });
  const after = (clearsOnLongRest: boolean, length: "short" | "long") =>
    restedState(definition, sheet, reduced(clearsOnLongRest), length).hitPointMaximumReduction;

  it("clears on a long rest and holds through a short one", () => {
    expect(after(true, "long")).toBeNull();
    expect(after(true, "short")).toEqual({ amount: 5, clearsOnLongRest: true });
  });

  it("holds through a long rest where marked to", () => {
    expect(after(false, "long")).toEqual({ amount: 5, clearsOnLongRest: false });
  });

  it("leaves current hit points at the whole maximum while a feature keeps it", () => {
    const whole = { ...reduced(false), hitPoints: { current: 25, temporary: 0 } };
    const current = (keptBy: string | null) =>
      restedState(definition, { ...sheet, hitPointMaximumKeptBy: keptBy }, whole, "short").hitPoints
        .current;
    expect(current("Inured to Undeath")).toBe(25);
    expect(current(null)).toBe(20);
  });
});

describe("a rest and temporary modifiers", () => {
  const definition = { edition: "one" as const, houseRules: {}, inventory: [], overrides: {} };
  const modifier = (name: string, endsOn: "short" | "long" | null) => ({
    name,
    target: { kind: "armorClass" as const },
    amount: -1,
    endsOn,
  });
  const held = {
    ...defaultCharacterState(),
    temporaryModifiers: [
      modifier("Until removed", null),
      modifier("Rest", "short"),
      modifier("Long", "long"),
    ],
  };
  const left = (length: "short" | "long") =>
    restedState(definition, sheet, held, length).temporaryModifiers.map(({ name }) => name);

  it("ends the one that ends on any rest at a short rest, keeping the others", () => {
    expect(left("short")).toEqual(["Until removed", "Long"]);
  });

  it("lowers current hit points to the maximum left once a modifier to it ends", () => {
    const aid = {
      name: "Aid",
      target: { kind: "hitPointMaximum" as const },
      amount: 5,
      endsOn: "short" as const,
    };
    const full = {
      ...defaultCharacterState(),
      hitPoints: { current: 30, temporary: 0 },
      temporaryModifiers: [aid],
    };
    expect(restedState(definition, sheet, full, "short").hitPoints.current).toBe(25);
  });

  it("ends both rest-bound modifiers at a long rest, keeping the one that stays until removed", () => {
    expect(left("long")).toEqual(["Until removed"]);
  });
});

describe("a rest and a feature's limited uses", () => {
  const features = [
    { key: "Race|Dwarf|PHB|Stone's Endurance", reset: "short" as const },
    { key: "Race|Half-Orc|PHB|Relentless Endurance", reset: "long" as const },
    { key: "Class|Warlock|PHB|Limited Wish", reset: "manual" as const },
  ];
  const used = {
    ...defaultCharacterState(),
    featureUses: features.map((feature) => ({ key: feature.key, expended: 1 })),
  };
  const spent = (length: "short" | "long") =>
    restedState(classic, sheet, used, length, undefined, features).featureUses;

  it("restores every feature's uses on a long rest but a manual one's", () => {
    expect(spent("long")).toEqual([{ key: features[2]?.key, expended: 1 }]);
  });

  it("restores only a short-rest feature's uses on a short rest", () => {
    expect(spent("short")).toEqual([
      { key: features[1]?.key, expended: 1 },
      { key: features[2]?.key, expended: 1 },
    ]);
  });
});

describe("a rest and an item's charges", () => {
  const listing = {
    ...classic,
    inventory: ["wand", "rod", "staff"].map((id) => ({
      id,
      ref: { name: id, source: "DMG" },
      quantity: 1,
      carried: true,
      equipped: false,
      attuned: false,
    })),
  };
  const used = {
    ...defaultCharacterState(),
    itemCharges: [
      { id: "wand", expended: 5 },
      { id: "rod", expended: 2 },
      { id: "staff", expended: 4 },
    ],
  };
  const recharges = [
    { id: "wand", max: 7, regained: 3 },
    { id: "rod", max: 3, regained: 6 },
  ];

  it("returns the regained charges to each recharging item on a long rest, never past what was spent", () => {
    expect(restedState(listing, sheet, used, "long", undefined, [], recharges).itemCharges).toEqual(
      [
        { id: "wand", expended: 2 },
        { id: "staff", expended: 4 },
      ],
    );
  });

  it("restores nothing on a short rest", () => {
    expect(
      restedState(listing, sheet, used, "short", undefined, [], recharges).itemCharges,
    ).toEqual(used.itemCharges);
  });

  it("drops the charges of an entry the inventory no longer lists, on either rest", () => {
    const gone = { ...listing, inventory: listing.inventory.filter((entry) => entry.id !== "rod") };
    for (const length of ["short", "long"] as const) {
      expect(restedState(gone, sheet, used, length).itemCharges.map(({ id }) => id)).toEqual([
        "wand",
        "staff",
      ]);
    }
  });
});
