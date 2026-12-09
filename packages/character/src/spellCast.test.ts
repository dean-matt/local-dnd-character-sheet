import { describe, expect, it } from "vitest";
import { featureLimitedUses } from "./featureLimitedUses.ts";
import {
  classFeatureGrantor,
  defaultCharacterState,
  flatAmount,
  restedState,
  spellBeams,
  spellCast,
  spellCastOptions,
  spellDamageDice,
  spellDamageRolls,
  spellEffect,
  spellTempHpDice,
  spellUses,
} from "./index.ts";
import { definition } from "./test/vex.ts";

const total = (computed: number, manual: number | null = null) => ({ computed, manual, terms: [] });

const sheet = {
  hitDice: [],
  spellSlots: [
    { level: 1, total: total(4) },
    { level: 2, total: total(3) },
    { level: 3, total: total(2, 0) },
  ],
  pactSlots: { level: 2, total: total(2) },
  classResources: [],
};

const state = {
  ...defaultCharacterState(),
  spellSlots: [{ level: 2, total: 3, expended: 3 }],
};

const BLESS = { name: "Bless", source: "XPHB" };
const HEX = { name: "Hex", source: "XPHB" };

describe("spellCastOptions", () => {
  it("offers each slot level from the spell's own up, counting what is left", () => {
    expect(
      spellCastOptions({ level: 2, ritual: false }, { ...sheet, pactSlots: null }, state),
    ).toEqual([{ via: "slot", level: 2, left: 0 }]);
    expect(
      spellCastOptions({ level: 1, ritual: false }, { ...sheet, pactSlots: null }, state),
    ).toEqual([
      { via: "slot", level: 1, left: 4 },
      { via: "slot", level: 2, left: 0 },
    ]);
  });

  it("offers a cantrip at 0 with no slot", () => {
    expect(spellCastOptions({ level: 0, ritual: false }, sheet, state)).toEqual([
      { via: "cantrip", level: 0, left: null },
    ]);
  });

  it("offers a ritual cast at the spell's own level beside its slots", () => {
    expect(
      spellCastOptions({ level: 3, ritual: true }, { ...sheet, pactSlots: null }, state),
    ).toEqual([{ via: "ritual", level: 3, left: null }]);
  });

  it("offers the pact slot at its own level for a spell of that level or lower", () => {
    const pact = { ...sheet, spellSlots: [] };
    expect(spellCastOptions({ level: 1, ritual: false }, pact, state)).toEqual([
      { via: "pact", level: 2, left: 2 },
    ]);
    expect(spellCastOptions({ level: 2, ritual: false }, pact, state)).toHaveLength(1);
    expect(spellCastOptions({ level: 3, ritual: false }, pact, state)).toEqual([]);
  });
});

const MONK = { name: "Monk", source: "PHB" };
const ki = (maximum: number | null, expended: number) => ({
  derived: {
    ...sheet,
    spellSlots: [],
    pactSlots: null,
    classResources: [
      { class: MONK, key: "ki_points", maximum: maximum === null ? null : total(maximum) },
    ],
  },
  state: {
    ...defaultCharacterState(),
    classResources: [{ class: MONK, key: "ki_points", maximum, expended }],
  },
});
const DARKNESS = { level: 2, ritual: false, cost: { amount: 2, resource: "Ki" } };

describe("a spell a feature casts for a pool", () => {
  it("offers the pool's cast at the spell's own level, with the points left", () => {
    const held = ki(5, 1);
    expect(spellCastOptions(DARKNESS, held.derived, held.state)).toEqual([
      { via: "pool", level: 2, left: 4, pool: { class: MONK, key: "ki_points", amount: 2 } },
    ]);
  });

  it("names the pool by its singular or plural, bare or with Points", () => {
    for (const resource of ["Ki", "Ki Points", "ki point"]) {
      const held = ki(5, 0);
      const options = spellCastOptions(
        { ...DARKNESS, cost: { amount: 2, resource } },
        held.derived,
        held.state,
      );
      expect(options.map(({ via }) => via)).toEqual(["pool"]);
    }
  });

  it("names the sorcery and focus pools by their own keys", () => {
    for (const [resource, key] of [
      ["Sorcery Point", "sorcery_points"],
      ["Focus Points", "focus_points"],
    ] as const) {
      const held = ki(5, 1);
      const pool = { ...(held.derived.classResources[0] as object), key };
      const options = spellCastOptions(
        { ...DARKNESS, cost: { amount: 2, resource } },
        { ...held.derived, classResources: [pool as never] },
        { ...held.state, classResources: [{ ...held.state.classResources[0], key } as never] },
      );
      expect(options).toEqual([
        { via: "pool", level: 2, left: 4, pool: { class: MONK, key, amount: 2 } },
      ]);
    }
  });

  it("lists the pool's cast before the slots and the ritual cast", () => {
    const held = ki(5, 0);
    const options = spellCastOptions(
      { level: 2, ritual: true, cost: DARKNESS.cost },
      { ...sheet, pactSlots: null, classResources: held.derived.classResources },
      { ...state, classResources: held.state.classResources },
    );
    expect(options.map(({ via }) => via)).toEqual(["pool", "slot", "ritual"]);
  });

  it("offers none where the sheet counts no such pool", () => {
    expect(
      spellCastOptions(
        { level: 2, ritual: false, cost: { amount: 1, resource: "Sorcery Point" } },
        ki(5, 0).derived,
        ki(5, 0).state,
      ),
    ).toEqual([]);
  });

  it("spends the cost from the pool and no slot", () => {
    const held = ki(5, 1);
    const [option] = spellCastOptions(DARKNESS, held.derived, held.state);
    const cast = spellCast(held.derived, held.state, {
      spell: { name: "Darkness", source: "PHB" },
      option: option as NonNullable<typeof option>,
      spend: true,
      concentrate: false,
    });
    expect(cast.state.classResources).toEqual([
      { class: MONK, key: "ki_points", maximum: 5, expended: 3 },
    ]);
  });

  it("refuses a cast the pool cannot pay for", () => {
    const held = ki(5, 4);
    const [option] = spellCastOptions(DARKNESS, held.derived, held.state);
    expect(() =>
      spellCast(held.derived, held.state, {
        spell: { name: "Darkness", source: "PHB" },
        option: option as NonNullable<typeof option>,
        spend: true,
        concentrate: false,
      }),
    ).toThrow(RangeError);
  });
});

const FAERIE_FIRE = {
  level: 1,
  ritual: false,
  uses: { key: "spell|race|PHB|Drow|Faerie Fire", count: 1 },
};

describe("a spell a feature casts by spending a use", () => {
  const spent = (expended: number) => ({
    ...defaultCharacterState(),
    featureUses: [{ key: FAERIE_FIRE.uses.key, expended }],
  });
  const cast = (from: ReturnType<typeof spent>) => {
    const [option] = spellCastOptions(FAERIE_FIRE, sheet, from);
    return spellCast(sheet, from, {
      spell: { name: "Faerie Fire", source: "PHB" },
      option: option as NonNullable<typeof option>,
      spend: true,
      concentrate: false,
    });
  };

  it("lists the use's cast first, with the uses left", () => {
    expect(spellCastOptions(FAERIE_FIRE, sheet, spent(0))[0]).toEqual({
      via: "use",
      level: 1,
      left: 1,
      use: { ...FAERIE_FIRE.uses, left: 1 },
    });
    expect(spellCastOptions(FAERIE_FIRE, sheet, spent(1))[0]?.left).toBe(0);
  });

  it("spends the use and no slot", () => {
    const after = cast(spent(0)).state;
    expect(after.featureUses).toEqual([{ key: FAERIE_FIRE.uses.key, expended: 1 }]);
    expect(after.spellSlots).toEqual([]);
  });

  it("refuses a cast with no use left", () => {
    expect(() => cast(spent(1))).toThrow(RangeError);
  });
});

describe("a spell a feature casts with the pact slot, once", () => {
  const uses = { key: "optionalFeature|PHB|Sign of Ill Omen", count: 1, slot: true as const };
  const bane = { level: 1, ritual: false, uses };
  const held = (expended: number) => ({
    ...defaultCharacterState(),
    featureUses: [{ key: uses.key, expended }],
  });

  it("offers the pact slot cast carrying the use, after the plain casts of a spell picked", () => {
    const options = spellCastOptions(bane, sheet, held(0));
    expect(options.map(({ via, use }) => [via, use?.left])).toEqual([
      ["slot", undefined],
      ["slot", undefined],
      ["pact", undefined],
      ["pact", 1],
    ]);
  });

  it("offers only the pact slot cast carrying the use for a spell it grants", () => {
    const options = spellCastOptions({ ...bane, granted: true }, sheet, held(0));
    expect(options.map(({ via }) => via)).toEqual(["pact"]);
  });

  it("spends the pact slot and the use together", () => {
    const [option] = spellCastOptions({ ...bane, granted: true }, sheet, held(0));
    const after = spellCast(sheet, held(0), {
      spell: { name: "Bane", source: "PHB" },
      option: option as NonNullable<typeof option>,
      spend: true,
      concentrate: false,
    }).state;
    expect(after.pactSlots).toEqual({ level: 2, total: 2, expended: 1 });
    expect(after.featureUses).toEqual([{ key: uses.key, expended: 1 }]);
  });
});

describe("spellUses", () => {
  const arcanum = { name: "Mystic Arcanum (6th level)", source: "PHB" };
  const limited = {
    limitedUses: [
      {
        feature: arcanum,
        origin: "class" as const,
        level: 11,
        key: "feature|Warlock|PHB|||11|PHB|Mystic Arcanum (6th level)",
        count: 1,
        reset: "long" as const,
      },
    ],
  };

  it("takes the uses a grantor gives the spell", () => {
    const uses = { key: "k", count: 2 };
    expect(spellUses({ uses }, limited)).toBe(uses);
  });

  it("takes the uses of the class feature a spell was picked for", () => {
    expect(
      spellUses({ pickedFor: { kind: "classFeature", ref: arcanum, level: 11 } }, limited),
    ).toEqual({
      key: limited.limitedUses[0]?.key,
      count: 1,
    });
  });

  it("finds none for a feature that counts none, or a pick made for a race", () => {
    const magical = { name: "Magical Secrets", source: "PHB" };
    expect(
      spellUses({ pickedFor: { kind: "classFeature", ref: magical, level: 11 } }, limited),
    ).toBeUndefined();
    expect(spellUses({ pickedFor: { kind: "race", ref: arcanum } }, limited)).toBeUndefined();
  });
});

describe("a spell picked for a 2024 Mystic Arcanum", () => {
  const warlock = {
    ...definition,
    feats: [],
    optionalFeatures: [],
    levels: Array.from({ length: 13 }, () => ({ class: { name: "Warlock", source: "XPHB" } })),
  };
  const limitedUses = featureLimitedUses(warlock, () => 0);
  const pickedFor = classFeatureGrantor({
    name: "Mystic Arcanum",
    source: "XPHB",
    className: "Warlock",
    classSource: "XPHB",
    level: 13,
  });
  const uses = spellUses({ pickedFor }, { limitedUses });
  const derived = {
    ...sheet,
    hitPointMaximum: total(80),
    hitPointMaximumKeptBy: null,
    startableFeatures: [],
  };
  const [option] = spellCastOptions({ level: 7, ritual: false, uses }, derived, state);
  const cast = spellCast(derived, state, {
    spell: { name: "Forcecage", source: "XPHB" },
    option: option as NonNullable<typeof option>,
    spend: true,
    concentrate: false,
  }).state;

  it("spends the level 13 feature's one use instead of a slot", () => {
    expect(option).toEqual({
      via: "use",
      level: 7,
      left: 1,
      use: { key: uses?.key, count: 1, left: 1 },
    });
    expect(cast.featureUses).toEqual([{ key: uses?.key, expended: 1 }]);
    expect(cast.spellSlots).toEqual(state.spellSlots);
    expect(cast.pactSlots).toEqual(state.pactSlots);
  });

  it("leaves the level 11 feature's use unspent", () => {
    const level11 = spellUses({ pickedFor: { ...pickedFor, level: 11 } }, { limitedUses });
    expect(level11?.key).toBeDefined();
    expect(level11?.key).not.toBe(uses?.key);
  });

  it("has its spent use restored by a long rest", () => {
    const resting = { edition: "one" as const, houseRules: {}, inventory: [], overrides: {} };
    expect(restedState(resting, derived, cast, "long", undefined, limitedUses).featureUses).toEqual(
      [],
    );
  });
});

describe("spellCast", () => {
  it("spends the chosen slot and nothing else", () => {
    const option = { via: "slot" as const, level: 1, left: 4 };
    const cast = spellCast(sheet, state, { spell: BLESS, option, spend: true, concentrate: false });
    expect(cast.state).toEqual({
      ...state,
      spellSlots: [
        { level: 1, total: 4, expended: 1 },
        { level: 2, total: 3, expended: 3 },
      ],
    });
    expect(cast.ended).toBeNull();
  });

  it("spends a pact slot", () => {
    const option = { via: "pact" as const, level: 2, left: 2 };
    const cast = spellCast(sheet, state, { spell: HEX, option, spend: true, concentrate: false });
    expect(cast.state.pactSlots).toEqual({ level: 2, total: 2, expended: 1 });
    expect(cast.state.spellSlots).toEqual(state.spellSlots);
  });

  it("spends no slot for a ritual or a cantrip", () => {
    for (const via of ["ritual", "cantrip"] as const) {
      const option = { via, level: 1, left: null };
      const cast = spellCast(sheet, state, {
        spell: BLESS,
        option,
        spend: true,
        concentrate: false,
      });
      expect(cast.state).toEqual(state);
    }
  });

  it("refuses a spend with no slot left", () => {
    const option = { via: "slot" as const, level: 2, left: 0 };
    expect(() =>
      spellCast(sheet, state, { spell: BLESS, option, spend: true, concentrate: false }),
    ).toThrow(RangeError);
  });

  it("concentrates at the cast's level, naming what it ended, in the same state", () => {
    const held = { ...state, concentration: { spell: HEX, level: 1 } };
    const option = { via: "slot" as const, level: 1, left: 4 };
    const cast = spellCast(sheet, held, { spell: BLESS, option, spend: true, concentrate: true });
    expect(cast.state.concentration).toEqual({ spell: BLESS, level: 1 });
    expect(cast.state.spellSlots[0]).toEqual({ level: 1, total: 4, expended: 1 });
    expect(cast.ended).toEqual({ spell: HEX, level: 1 });
  });

  it("records the encounter round a concentration spell was cast in", () => {
    const running = { ...state, encounter: { round: 3, initiative: null } };
    const option = { via: "slot" as const, level: 2, left: 0 };
    const cast = spellCast(sheet, running, {
      spell: BLESS,
      option,
      spend: false,
      concentrate: true,
    });
    expect(cast.state.concentration).toEqual({ spell: BLESS, level: 2, round: 3 });
  });

  it("leaves the slot alone where the spend is switched off", () => {
    const option = { via: "slot" as const, level: 2, left: 0 };
    const cast = spellCast(sheet, state, { spell: BLESS, option, spend: false, concentrate: true });
    expect(cast.state).toEqual({ ...state, concentration: { spell: BLESS, level: 2 } });
  });
});

describe("spellBeams", () => {
  const blast = {
    level: 0,
    beamTiers: [
      { level: 5, count: 2 },
      { level: 11, count: 3 },
    ],
  };

  it("counts the beams at the character's level", () => {
    expect(spellBeams(blast, 4)).toBeUndefined();
    expect(spellBeams(blast, 5)).toBe(2);
    expect(spellBeams(blast, 20)).toBe(3);
  });
});

describe("spellDamageDice", () => {
  const bolt = {
    level: 0,
    damageDice: "1d10",
    damageTiers: [
      { level: 1, dice: "1d10" },
      { level: 5, dice: "2d10" },
      { level: 11, dice: "3d10" },
    ],
  };
  const fireball = { level: 3, damageDice: "8d6", damageUpcast: "1d6" };

  it("rolls a cantrip's tier at the character's level", () => {
    expect(spellDamageDice(bolt, 0, 4)).toBe("1d10");
    expect(spellDamageDice(bolt, 0, 5)).toBe("2d10");
    expect(spellDamageDice(bolt, 0, 20)).toBe("3d10");
  });

  it("adds the upcast step once per slot level above the spell's", () => {
    expect(spellDamageDice(fireball, 3, 9)).toBe("8d6");
    expect(spellDamageDice(fireball, 5, 9)).toBe("10d6");
    expect(spellDamageDice({ ...fireball, damageUpcast: "1d8" }, 4, 9)).toBe("8d6+1d8");
  });

  it("rolls the printed dice where nothing scales, and nothing where none print", () => {
    expect(spellDamageDice({ level: 1, damageDice: "1d4 + 1" }, 3, 9)).toBe("1d4 + 1");
    expect(spellDamageDice({ level: 1 }, 3, 9)).toBeUndefined();
  });
});

describe("spellTempHpDice", () => {
  it("adds a dice amount's step once for each slot level above the spell's", () => {
    const falseLife = { level: 1, tempHpDice: "2d4+4", tempHpUpcast: "5" };
    expect(spellTempHpDice(falseLife, 1)).toBe("2d4+4");
    expect(spellTempHpDice(falseLife, 3)).toBe("2d4+4+5+5");
  });

  it("is undefined where the spell prints no amount", () => {
    expect(spellTempHpDice({ level: 1 }, 1)).toBeUndefined();
  });
});

describe("flatAmount", () => {
  it("totals an amount that starts with no die", () => {
    expect(flatAmount("5+5+5")).toBe(15);
    expect(flatAmount("1d4+4+5")).toBeUndefined();
  });
});

describe("spellEffect", () => {
  it("records what a cast does by name and source", () => {
    expect(spellEffect({ name: "Cure Wounds", source: "XPHB" })).toBe("heal");
    expect(spellEffect({ name: "False Life", source: "PHB" })).toBe("tempHp");
    expect(spellEffect({ name: "Heroism", source: "PHB" })).toBe("narrative");
    expect(spellEffect({ name: "Fireball", source: "PHB" })).toBeUndefined();
    expect(spellEffect({ name: "Cure Wounds" })).toBeUndefined();
  });
});

describe("spellDamageRolls", () => {
  const blast = {
    level: 0,
    beamTiers: [
      { level: 5, count: 2 },
      { level: 11, count: 3 },
      { level: 17, count: 4 },
    ],
  };
  const agonizing = { source: "Agonizing Blast", bonus: 3, dice: null, offer: null };
  const once = {
    source: "Empowered Evocation",
    bonus: 4,
    dice: null,
    offer: "to one damage roll of the spell",
  };

  it("rolls each beam with the bonus that always applies", () => {
    expect(spellDamageRolls(blast, "1d10", [agonizing], 5)).toEqual([
      {
        beam: 1,
        taken: [agonizing],
        notation: "1d10+3",
        terms: [{ source: "Agonizing Blast", value: 3 }],
      },
      {
        beam: 2,
        taken: [agonizing],
        notation: "1d10+3",
        terms: [{ source: "Agonizing Blast", value: 3 }],
      },
    ]);
  });

  it("rolls 1, 2, 3 and 4 beams at character levels 1, 5, 11 and 17", () => {
    const counts = [1, 5, 11, 17].map((level) => spellDamageRolls(blast, "1d10", [], level).length);
    expect(counts).toEqual([1, 2, 3, 4]);
  });

  it("adds a bonus taken to one damage roll to the first beam alone", () => {
    const rolls = spellDamageRolls(blast, "1d10", [agonizing, once], 11);
    expect(rolls.map(({ notation }) => notation)).toEqual(["1d10+7", "1d10+3", "1d10+3"]);
  });

  it("rolls once, unnumbered, for a spell with no beam tiers", () => {
    const fireball = { level: 3 };
    expect(spellDamageRolls(fireball, "8d6", [once], 5)).toEqual([
      { taken: [once], notation: "8d6+4", terms: [{ source: "Empowered Evocation", value: 4 }] },
    ]);
  });
});
