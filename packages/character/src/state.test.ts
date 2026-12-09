import { describe, expect, it } from "vitest";
import {
  characterStateRecordSchema,
  characterStateSchema,
  companionHitPoints,
  defaultCharacterState,
  featureUsesKey,
  featureUsesSpent,
  hitDicePoolSchema,
  itemChargesSpent,
  resourceSchema,
  spellSlotSchema,
  spentAmmunitionOf,
  withAmmunitionSpent,
  withCompanionHitPoints,
  withFeatureUse,
  withItemChargesSpent,
  withoutSummon,
  withSummon,
  withSummonHitPoints,
} from "./index.ts";
import { state } from "./test/vex.ts";

describe("round trips", () => {
  it("preserves state through parse", () => {
    expect(characterStateSchema.parse(structuredClone(state))).toEqual(state);
  });

  it("survives a JSON round trip, as the database column does", () => {
    expect(characterStateSchema.parse(JSON.parse(JSON.stringify(state)))).toEqual(state);
  });

  it("preserves a stored state record through parse", () => {
    const record = {
      characterId: "1",
      state,
      updatedAt: "2026-01-01T00:00:00.000Z",
    };
    expect(characterStateRecordSchema.parse(structuredClone(record))).toEqual(record);
  });
});

describe("default state", () => {
  it("is unhurt, unspent and unconditioned", () => {
    expect(defaultCharacterState()).toEqual({
      hitPoints: { current: null, temporary: 0 },
      hitPointMaximumReduction: null,
      hitDice: [],
      spellSlots: [],
      pactSlots: null,
      conditions: [],
      customConditions: [],
      resources: [],
      classResources: [],
      featureUses: [],
      itemCharges: [],
      companionDamage: [],
      summons: [],
      spentAmmunition: [],
      activeEffects: [],
      temporaryModifiers: [],
      concentration: null,
      encounter: null,
      turn: {
        action: false,
        bonusAction: false,
        reaction: false,
        movement: false,
        addedActions: [],
        features: [],
      },
      deathSaves: { successes: 0, failures: 0 },
      exhaustion: 0,
      inspiration: false,
      bardicInspiration: null,
      wildShape: null,
      polymorph: null,
    });
  });

  it("parses as a character's state", () => {
    expect(characterStateSchema.safeParse(defaultCharacterState()).success).toBe(true);
  });
});

describe("counters cannot exceed their pool", () => {
  it("rejects spending more slots than exist", () => {
    expect(spellSlotSchema.safeParse({ level: 1, total: 2, expended: 3 }).success).toBe(false);
  });

  it("rejects more hit dice remaining than total", () => {
    expect(hitDicePoolSchema.safeParse({ die: 8, total: 2, remaining: 3 }).success).toBe(false);
  });

  it("rejects a resource above its maximum", () => {
    expect(
      resourceSchema.safeParse({ name: "Ki", current: 6, maximum: 5, resetsOn: "short" }).success,
    ).toBe(false);
  });

  it("rejects a class resource spent past its maximum, but not an unlimited one", () => {
    const pool = (maximum: number | null) => ({
      ...state,
      classResources: [
        { class: { name: "Barbarian", source: "PHB" }, key: "rages", maximum, expended: 7 },
      ],
    });
    expect(characterStateSchema.safeParse(pool(6)).success).toBe(false);
    expect(characterStateSchema.safeParse(pool(null)).success).toBe(true);
  });

  it("rejects a die size that is not a hit die", () => {
    expect(hitDicePoolSchema.safeParse({ die: 20, total: 1, remaining: 1 }).success).toBe(false);
  });
});

describe("invariants a duplicate row would break", () => {
  it("rejects two pools of the same hit die size", () => {
    const split = {
      ...state,
      hitDice: [
        { die: 8, total: 3, remaining: 3 },
        { die: 8, total: 3, remaining: 3 },
      ],
    };
    expect(characterStateSchema.safeParse(split).success).toBe(false);
  });

  it("rejects two rows for the same slot level", () => {
    const split = {
      ...state,
      spellSlots: [
        { level: 1, total: 2, expended: 0 },
        { level: 1, total: 2, expended: 1 },
      ],
    };
    expect(characterStateSchema.safeParse(split).success).toBe(false);
  });
});

describe("a state stored before class resources", () => {
  it("parses with none spent", () => {
    const { classResources: _, ...stored } = state;
    expect(characterStateSchema.parse(structuredClone(stored)).classResources).toEqual([]);
  });
});

describe("a key the schema does not name", () => {
  it("fails the state parse rather than letting the key vanish on the next save", () => {
    const newer = { ...state, readied: { name: "Bless", source: "XPHB" } };
    const result = characterStateSchema.safeParse(newer);

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]).toMatchObject({
      code: "unrecognized_keys",
      keys: ["readied"],
    });
  });

  it("fails inside a nested object, not only at the top level", () => {
    const nested = { ...state, hitPoints: { ...state.hitPoints, maximum: 40 } };
    expect(characterStateSchema.safeParse(nested).success).toBe(false);
  });
});

describe("exhaustion", () => {
  it("is held as a level, with no reference in the condition list", () => {
    const parsed = characterStateSchema.parse(
      structuredClone({ ...state, conditions: [], exhaustion: 3 }),
    );

    expect(parsed.exhaustion).toBe(3);
    expect(parsed.conditions).toEqual([]);
  });

  /** The two catalog sources, and a homebrew one the name-alone match still has to catch. */
  it.each(["PHB", "XPHB", "hb_conditions"])(
    "rejects the %s condition row beside the level",
    (source) => {
      const both = { ...state, conditions: [{ name: "Exhaustion", source }] };
      expect(characterStateSchema.safeParse(both).success).toBe(false);
    },
  );

  it("rejects the row even where the level says zero", () => {
    const silent = {
      ...state,
      conditions: [{ name: "Exhaustion", source: "XPHB" }],
      exhaustion: 0,
    };
    expect(characterStateSchema.safeParse(silent).success).toBe(false);
  });

  it("accepts every other condition row", () => {
    const prone = { ...state, conditions: [{ name: "Prone", source: "XPHB" }] };
    expect(characterStateSchema.safeParse(prone).success).toBe(true);
  });
});

describe("active effects", () => {
  it("stores and reads back an effect other than Rage, and refuses one listed twice", () => {
    const blessed = { ...state, activeEffects: [{ name: "Rage" }, { name: "Bless" }] };
    expect(characterStateSchema.parse(structuredClone(blessed))).toEqual(blessed);
    expect(characterStateSchema.parse(JSON.parse(JSON.stringify(blessed))).activeEffects).toEqual([
      { name: "Rage" },
      { name: "Bless" },
    ]);
    const twice = { ...state, activeEffects: [{ name: "Bless" }, { name: "Bless" }] };
    expect(characterStateSchema.safeParse(twice).success).toBe(false);
  });

  it("stores two effects of one name apart by their keys, and refuses a key listed twice", () => {
    const race = { name: "Keen Senses", key: "trait|homebrew|r|Keen Senses" };
    const subrace = { name: "Keen Senses", key: "trait|homebrew|r|1|Keen Senses" };
    const twins = { ...state, activeEffects: [race, subrace, { name: "Keen Senses" }] };
    expect(characterStateSchema.parse(structuredClone(twins))).toEqual(twins);
    const twice = { ...state, activeEffects: [race, { ...race, round: 2 }] };
    expect(characterStateSchema.safeParse(twice).success).toBe(false);
  });

  it("parses a state stored before them with none active", () => {
    const { activeEffects: _, ...stored } = state;
    expect(characterStateSchema.parse(structuredClone(stored)).activeEffects).toEqual([]);
  });
});

describe("feature uses", () => {
  const lucky = featureUsesKey(["feat", "PHB"], "Lucky");
  const relentless = featureUsesKey(["trait", "catalog|Half-Orc|PHB"], "Relentless Endurance");

  it("replaces one feature's spent uses, or adds them, leaving the others", () => {
    const spent = withFeatureUse({ ...state, featureUses: [] }, lucky, 1);
    const both = withFeatureUse(spent, relentless, 1);
    expect(withFeatureUse(both, lucky, 2).featureUses).toEqual([
      { key: relentless, expended: 1 },
      { key: lucky, expended: 2 },
    ]);
  });

  it("reads spent uses capped at the count, and none where state holds none", () => {
    const spent = withFeatureUse({ ...state, featureUses: [] }, lucky, 3);
    expect(featureUsesSpent(spent, lucky, 5)).toBe(3);
    expect(featureUsesSpent(spent, lucky, 2)).toBe(2);
    expect(featureUsesSpent(spent, relentless, 1)).toBe(0);
  });

  it("refuses a feature listed twice", () => {
    const twice = {
      ...state,
      featureUses: [
        { key: lucky, expended: 1 },
        { key: lucky, expended: 2 },
      ],
    };
    expect(characterStateSchema.safeParse(twice).success).toBe(false);
  });

  it("parses a state stored before them with none spent", () => {
    const { featureUses: _, ...stored } = state;
    expect(characterStateSchema.parse(structuredClone(stored)).featureUses).toEqual([]);
  });
});

describe("custom conditions", () => {
  it("stores and reads back a name the catalog lacks", () => {
    const marked = { ...state, customConditions: ["Marked", "Cursed"] };
    expect(characterStateSchema.parse(structuredClone(marked))).toEqual(marked);
  });

  it("refuses a name listed twice or taking Exhaustion's, in any case", () => {
    for (const customConditions of [["Marked", "marked"], ["exhaustion"]]) {
      expect(characterStateSchema.safeParse({ ...state, customConditions }).success).toBe(false);
    }
  });

  it("parses a state stored before them with none", () => {
    const { customConditions: _, ...stored } = state;
    expect(characterStateSchema.parse(structuredClone(stored)).customConditions).toEqual([]);
  });
});

describe("a reduction to the hit point maximum", () => {
  it("stores an amount of 1 or more and whether a long rest clears it", () => {
    const reduced = { ...state, hitPointMaximumReduction: { amount: 5, clearsOnLongRest: false } };
    expect(characterStateSchema.parse(structuredClone(reduced))).toEqual(reduced);
    for (const amount of [0, 1.5]) {
      const invalid = { ...state, hitPointMaximumReduction: { amount, clearsOnLongRest: true } };
      expect(characterStateSchema.safeParse(invalid).success).toBe(false);
    }
  });

  it("parses a state stored before it as none", () => {
    const { hitPointMaximumReduction: _, ...stored } = state;
    expect(characterStateSchema.parse(structuredClone(stored)).hitPointMaximumReduction).toBeNull();
  });
});

describe("temporary modifiers", () => {
  const curse = { name: "Curse", target: { kind: "armorClass" }, amount: -1, endsOn: null };
  const stored = (...temporaryModifiers: unknown[]) => ({ ...state, temporaryModifiers });

  it("stores each target, and reads back as stored", () => {
    const targets = [
      { kind: "save", ability: "wis" },
      { kind: "skill", ref: { name: "Stealth", source: "PHB" } },
      { kind: "check" },
      { kind: "attackRolls" },
      { kind: "speed" },
      { kind: "hitPointMaximum" },
    ];
    const held = stored(curse, ...targets.map((target) => ({ ...curse, target, endsOn: "long" })));
    expect(characterStateSchema.parse(structuredClone(held))).toEqual(held);
  });

  it("refuses an amount of 0, a blank name, the reduction's label and a target it does not name", () => {
    for (const bad of [
      { amount: 0 },
      { name: " " },
      { name: " maximum reduction" },
      { target: { kind: "luck" } },
    ]) {
      expect(characterStateSchema.safeParse(stored({ ...curse, ...bad })).success).toBe(false);
    }
  });

  it("refuses the same name on the same target twice, but not on another", () => {
    expect(characterStateSchema.safeParse(stored(curse, { ...curse, amount: 2 })).success).toBe(
      false,
    );
    expect(
      characterStateSchema.safeParse(stored(curse, { ...curse, target: { kind: "speed" } }))
        .success,
    ).toBe(true);
  });

  it("parses a state stored before it as none", () => {
    const { temporaryModifiers: _, ...before } = state;
    expect(characterStateSchema.parse(structuredClone(before)).temporaryModifiers).toEqual([]);
  });
});

describe("inspiration", () => {
  it("stores and reads back as held", () => {
    const held = { ...state, inspiration: true };
    expect(characterStateSchema.parse(structuredClone(held))).toEqual(held);
  });

  it("parses a state stored before it as none", () => {
    const { inspiration: _, ...stored } = state;
    expect(characterStateSchema.parse(structuredClone(stored)).inspiration).toBe(false);
  });
});

describe("wild shape", () => {
  it("stores a form and reads back, and a state stored before it holds none", () => {
    const shaped = { ...state, wildShape: { name: "Wolf", source: "MM" } };
    expect(characterStateSchema.parse(structuredClone(shaped))).toEqual(shaped);
    const { wildShape: _, ...stored } = state;
    expect(characterStateSchema.parse(structuredClone(stored)).wildShape).toBeNull();
  });

  it("stores the form's hit points, refusing 0 and a current over the maximum", () => {
    const shaped = (current: number) => ({
      ...state,
      wildShape: { name: "Wolf", source: "MM", hitPoints: { current, maximum: 11 } },
    });
    expect(characterStateSchema.parse(structuredClone(shaped(4)))).toEqual(shaped(4));
    expect(characterStateSchema.safeParse(shaped(0)).success).toBe(false);
    expect(characterStateSchema.safeParse(shaped(12)).success).toBe(false);
  });
});

describe("polymorph", () => {
  it("stores a form and reads back, and a state stored before it holds none", () => {
    const shaped = { ...state, polymorph: { name: "Giant Ape", source: "MM" } };
    expect(characterStateSchema.parse(structuredClone(shaped))).toEqual(shaped);
    const { polymorph: _, ...stored } = state;
    expect(characterStateSchema.parse(structuredClone(stored)).polymorph).toBeNull();
  });

  it("stores the spell and the form's hit points, refusing another spell and 0", () => {
    const shaped = (polymorph: object) => ({
      ...state,
      polymorph: { name: "Giant Ape", source: "MM", ...polymorph },
    });
    const held = shaped({ spell: "True Polymorph", hitPoints: { current: 4, maximum: 157 } });
    expect(characterStateSchema.parse(structuredClone(held))).toEqual(held);
    const granted = shaped({ spell: "True Polymorph", grantedTemporary: true });
    expect(characterStateSchema.parse(structuredClone(granted))).toEqual(granted);
    expect(characterStateSchema.safeParse(shaped({ spell: "Shapechange" })).success).toBe(false);
    const dropped = shaped({ hitPoints: { current: 0, maximum: 157 } });
    expect(characterStateSchema.safeParse(dropped).success).toBe(false);
  });
});

describe("bardic inspiration", () => {
  it("stores a die size and reads back, and a state stored before it holds none", () => {
    const held = { ...state, bardicInspiration: 8 as const };
    expect(characterStateSchema.parse(structuredClone(held))).toEqual(held);
    const { bardicInspiration: _, ...stored } = state;
    expect(characterStateSchema.parse(structuredClone(stored)).bardicInspiration).toBeNull();
  });

  it("rejects a size a bard cannot grant", () => {
    expect(characterStateSchema.safeParse({ ...state, bardicInspiration: 4 }).success).toBe(false);
  });
});

describe("concentration", () => {
  const hold = { spell: { name: "Hold Person", source: "PHB" }, level: 3 };

  it("holds one catalog or homebrew spell at a level from 0 to 9, or none", () => {
    for (const concentration of [
      null,
      hold,
      { spell: { homebrewId: "hb-1" }, level: 0 },
      { ...hold, level: 9 },
    ]) {
      const held = { ...state, concentration };
      expect(characterStateSchema.parse(JSON.parse(JSON.stringify(held)))).toEqual(held);
    }
  });

  it("refuses a level outside 0 to 9, a list of spells, or a spell with no reference", () => {
    for (const concentration of [
      { ...hold, level: 10 },
      { ...hold, level: -1 },
      { ...hold, level: 1.5 },
      [hold],
      { level: 1 },
    ]) {
      expect(characterStateSchema.safeParse({ ...state, concentration }).success).toBe(false);
    }
  });

  it("parses a state stored before it with none held", () => {
    const { concentration: _, ...stored } = state;
    expect(characterStateSchema.parse(structuredClone(stored)).concentration).toBeNull();
  });
});

describe("companion hit points", () => {
  const keys = new Set(["defender", "wolf"]);
  const STEEL = { name: "Steel Defender", source: "TCE" };
  const WOLF = { name: "Wolf", source: "MM" };
  const defender = { key: "defender", creature: STEEL };

  it("stores the damage left by a companion's hit points and drops a companion no longer held", () => {
    const held = {
      ...state,
      companionDamage: [
        { key: "gone", creature: STEEL, damage: 2 },
        { key: "wolf", creature: WOLF, damage: 1 },
      ],
    };
    expect(withCompanionHitPoints(held, keys, defender, 12, 20).companionDamage).toEqual([
      { key: "wolf", creature: WOLF, damage: 1 },
      { key: "defender", creature: STEEL, damage: 8 },
    ]);
  });

  it("clamps to the range 0 to the maximum, storing nothing at full", () => {
    const hurt = withCompanionHitPoints(state, keys, defender, -5, 20);
    expect(hurt.companionDamage).toEqual([{ key: "defender", creature: STEEL, damage: 20 }]);
    expect(withCompanionHitPoints(hurt, keys, defender, 30, 20).companionDamage).toEqual([]);
  });

  it("reads what is left of the maximum, never below 0, and full where state holds no damage", () => {
    const hurt = withCompanionHitPoints(state, keys, defender, 5, 20);
    expect(companionHitPoints(hurt, defender, 25)).toBe(10);
    expect(companionHitPoints(hurt, defender, 10)).toBe(0);
    expect(companionHitPoints(hurt, { key: "wolf", creature: WOLF }, 11)).toBe(11);
  });

  it("reads a feature's newly picked creature at full, and replaces the old one's damage on a write", () => {
    const hurt = withCompanionHitPoints(state, keys, { key: "wolf", creature: STEEL }, 5, 20);
    const swapped = { key: "wolf", creature: WOLF };
    expect(companionHitPoints(hurt, swapped, 11)).toBe(11);
    expect(withCompanionHitPoints(hurt, keys, swapped, 8, 11).companionDamage).toEqual([
      { key: "wolf", creature: WOLF, damage: 3 },
    ]);
  });

  it("parses a state stored before it with no damage taken", () => {
    const { companionDamage: _, ...stored } = state;
    expect(characterStateSchema.parse(structuredClone(stored)).companionDamage).toEqual([]);
  });
});

describe("item charges", () => {
  const ids = new Set(["wand", "staff"]);

  it("replaces one entry's spent charges and drops the counter of an entry no longer listed", () => {
    const held = {
      ...state,
      itemCharges: [
        { id: "gone", expended: 2 },
        { id: "staff", expended: 1 },
      ],
    };
    expect(withItemChargesSpent(held, ids, "wand", 3).itemCharges).toEqual([
      { id: "staff", expended: 1 },
      { id: "wand", expended: 3 },
    ]);
  });

  it("stores nothing for an entry with no charges spent", () => {
    const held = withItemChargesSpent(state, ids, "wand", 2);
    expect(withItemChargesSpent(held, ids, "wand", 0).itemCharges).toEqual([]);
  });

  it("reads spent charges capped at the maximum, and none where state holds none", () => {
    const held = withItemChargesSpent(state, ids, "wand", 5);
    expect(itemChargesSpent(held, "wand", 3)).toBe(3);
    expect(itemChargesSpent(held, "staff", 3)).toBe(0);
  });

  it("parses a state stored before them with none spent", () => {
    const { itemCharges: _, ...stored } = state;
    expect(characterStateSchema.parse(structuredClone(stored)).itemCharges).toEqual([]);
  });
});

describe("spent ammunition", () => {
  const arrow = { type: "arrow|phb", ref: { name: "Arrow", source: "PHB" } };

  it("counts each piece fired and drops the record once all are recovered", () => {
    const two = withAmmunitionSpent(withAmmunitionSpent(state, arrow, 1), arrow, 1);
    expect(spentAmmunitionOf(two, "arrow|phb")?.count).toBe(2);
    const none = withAmmunitionSpent(withAmmunitionSpent(two, arrow, -1), arrow, -1);
    expect(none.spentAmmunition).toEqual([]);
    expect(spentAmmunitionOf(none, "arrow|phb")).toBeUndefined();
  });

  it("refuses to recover a piece that is not recorded as fired", () => {
    expect(() => withAmmunitionSpent(state, arrow, -1)).toThrow("no such ammunition");
  });

  it("keeps two items of one ammunition type apart", () => {
    const variant = { ...arrow, ref: { name: "Arrow", source: "XGE" } };
    const both = withAmmunitionSpent(withAmmunitionSpent(state, arrow, 1), variant, 1);
    expect(withAmmunitionSpent(both, variant, -1).spentAmmunition).toEqual([
      { ...arrow, count: 1 },
    ]);
  });

  it("parses a state stored before it with none spent", () => {
    const { spentAmmunition: _, ...stored } = state;
    expect(characterStateSchema.parse(structuredClone(stored)).spentAmmunition).toEqual([]);
  });
});

describe("summoned creatures", () => {
  const bat = {
    id: "a",
    creature: { name: "Bat", source: "MM" },
    spell: { ref: { name: "Find Familiar", source: "PHB" }, level: 1 },
    hitPoints: { current: 1, maximum: 1 },
  };
  const wolf = {
    id: "b",
    creature: { name: "Wolf", source: "MM" },
    name: "Grey",
    hitPoints: { current: 11, maximum: 11 },
  };

  it("adds one after those already summoned and dismisses one by its id", () => {
    const both = withSummon(withSummon(state, bat), wolf);
    expect(both.summons).toEqual([bat, wolf]);
    expect(withoutSummon(both, "a").summons).toEqual([wolf]);
  });

  it("clamps hit points to the range 0 to the maximum and leaves another creature be", () => {
    const both = withSummon(withSummon(state, bat), wolf);
    expect(withSummonHitPoints(both, "b", -4).summons[1]?.hitPoints.current).toBe(0);
    expect(withSummonHitPoints(both, "b", 40).summons[1]?.hitPoints.current).toBe(11);
    expect(withSummonHitPoints(both, "b", 5).summons[0]).toEqual(bat);
  });

  it("refuses hit points past the maximum and the same id twice", () => {
    const over = { ...wolf, hitPoints: { current: 12, maximum: 11 } };
    expect(characterStateSchema.safeParse({ ...state, summons: [over] }).success).toBe(false);
    expect(characterStateSchema.safeParse({ ...state, summons: [wolf, wolf] }).success).toBe(false);
  });

  it("parses a state stored before it with no creature summoned", () => {
    const { summons: _, ...stored } = state;
    expect(characterStateSchema.parse(structuredClone(stored)).summons).toEqual([]);
  });
});
