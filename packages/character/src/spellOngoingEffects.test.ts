import { describe, expect, it } from "vitest";
import {
  type CharacterState,
  concentrationEnded,
  concentrationLapsed,
  defaultCharacterState,
  effectDurations,
  effectEnded,
  encounterEnded,
  encounterStarted,
  ongoingEffectOf,
  restedState,
  roundAdvanced,
  spellCast,
  spellOngoingEffects,
} from "./index.ts";

const total = (computed: number) => ({ computed, manual: null, terms: [] });

const HASTE = { name: "Haste", source: "XPHB" };
const BLESS = { name: "Bless", source: "XPHB" };
const SHIELD = { name: "Shield", source: "XPHB" };
const MAGE_ARMOR = { name: "Mage Armor", source: "XPHB" };

const sheet = {
  hitDice: [],
  spellSlots: [
    { level: 1, total: total(4) },
    { level: 3, total: total(2) },
  ],
  pactSlots: null,
  classResources: [],
};

const slot = (level: number) => ({ via: "slot" as const, level, left: 2 });
const state = defaultCharacterState();

const cast = (
  from: CharacterState,
  spell: { name: string; source: string },
  effect: string,
  concentrate = true,
  level = 3,
) => spellCast(sheet, from, { spell, option: slot(level), spend: true, concentrate, effect }).state;

describe("spellOngoingEffects", () => {
  it("lists the effects a spell offers, by its row, and none for a spell with none", () => {
    expect(spellOngoingEffects(HASTE).map(({ name }) => name)).toEqual(["Haste"]);
    expect(
      spellOngoingEffects({ name: "Enlarge/Reduce", source: "PHB" }).map(({ name }) => name),
    ).toEqual(["Enlarge/Reduce (Enlarge)", "Enlarge/Reduce (Reduce)"]);
    expect(spellOngoingEffects({ name: "Fireball", source: "XPHB" })).toEqual([]);
    expect(spellOngoingEffects({ name: "Haste" })).toEqual([]);
  });

  it("finds an effect only under the spell that offers it", () => {
    expect(ongoingEffectOf(HASTE, "Haste")?.rounds).toBe(10);
    expect(ongoingEffectOf(BLESS, "Haste")).toBeUndefined();
  });

  it("ties the minimum armor class of Barkskin to the edition's row", () => {
    const minimum = (source: string) =>
      ongoingEffectOf({ name: "Barkskin", source }, "Barkskin")?.mechanics;
    expect(minimum("PHB")).toEqual([{ kind: "armorClass", minimum: 16 }]);
    expect(minimum("XPHB")).toEqual([{ kind: "armorClass", minimum: 17 }]);
  });
});

describe("casting a spell with an ongoing effect", () => {
  it("starts the effect in the same state as the slot spent and the concentration", () => {
    const after = cast(state, HASTE, "Haste");
    expect(after.activeEffects).toEqual([{ name: "Haste", spell: HASTE }]);
    expect(after.concentration).toEqual({ spell: HASTE, level: 3 });
    expect(after.spellSlots.find(({ level }) => level === 3)?.expended).toBe(1);
  });

  it("records the encounter round it began in", () => {
    const after = cast(encounterStarted(state), HASTE, "Haste");
    expect(after.activeEffects).toEqual([{ name: "Haste", spell: HASTE, round: 1 }]);
  });

  it("starts the effect afresh where it already runs", () => {
    const early = cast(encounterStarted(state), SHIELD, "Shield", false, 1);
    const later = roundAdvanced(early);
    expect(later.activeEffects).toEqual([{ name: "Shield", spell: SHIELD, round: 1 }]);
    const again = cast(
      { ...later, encounter: { round: 2, initiative: null } },
      SHIELD,
      "Shield",
      false,
      1,
    );
    expect(again.activeEffects).toEqual([{ name: "Shield", spell: SHIELD, round: 2 }]);
  });

  it("refuses an effect the spell does not record", () => {
    expect(() => cast(state, BLESS, "Haste")).toThrow(RangeError);
    expect(() => cast(state, { name: "Haste" } as never, "Haste")).toThrow(RangeError);
  });

  it("starts nothing where no effect is named", () => {
    const after = spellCast(sheet, state, {
      spell: BLESS,
      option: slot(1),
      spend: true,
      concentrate: true,
    }).state;
    expect(after.activeEffects).toEqual([]);
  });
});

describe("an effect that lasts with concentration", () => {
  const blessed = cast(state, BLESS, "Bless");

  it("ends when concentration ends, whatever ended it", () => {
    expect(concentrationEnded(blessed).activeEffects).toEqual([]);
    const down = { ...blessed, hitPoints: { ...blessed.hitPoints, current: 0 } };
    expect(concentrationLapsed(down).activeEffects).toEqual([]);
  });

  it("ends when concentration moves to another spell, and starts the new spell's", () => {
    const moved = cast(blessed, HASTE, "Haste");
    expect(moved.activeEffects).toEqual([{ name: "Haste", spell: HASTE }]);
  });

  it("leaves the effect of a spell cast without concentrating, and any other effect", () => {
    const armored = cast(blessed, MAGE_ARMOR, "Mage Armor", false, 1);
    expect(concentrationEnded(armored).activeEffects).toEqual([
      { name: "Mage Armor", spell: MAGE_ARMOR },
    ]);
    const rage = { ...blessed, activeEffects: [...blessed.activeEffects, { name: "Rage" }] };
    expect(concentrationEnded(rage).activeEffects).toEqual([{ name: "Rage" }]);
  });
});

describe("an effect that lasts its rounds", () => {
  const durations = effectDurations("one", [{ name: "Haste", rounds: 10 }]);

  it("ends once its rounds have passed in an encounter", () => {
    let running = cast(encounterStarted(state), HASTE, "Haste");
    for (let round = 1; round < 10; round++) {
      running = roundAdvanced(running, durations);
      expect(running.activeEffects).toHaveLength(1);
    }
    expect(roundAdvanced(running, durations).activeEffects).toEqual([]);
  });

  it("keeps the spell it came from when the encounter ends, so concentration still ends it", () => {
    const after = encounterEnded(cast(encounterStarted(state), BLESS, "Bless"));
    expect(after.activeEffects).toEqual([{ name: "Bless", spell: BLESS }]);
    expect(concentrationEnded(after).activeEffects).toEqual([]);
  });
});

describe("what Haste leaves when it ends", () => {
  const running = cast(state, HASTE, "Haste");
  const lethargy = "Haste lethargy: Speed 0 until the end of its next turn";

  it("holds the lethargy as conditions however the effect ends but a rest", () => {
    for (const ended of [
      concentrationEnded(running),
      effectEnded(running, "Haste"),
      roundAdvanced(
        { ...encounterStarted(state), ...cast(encounterStarted(state), HASTE, "Haste") },
        effectDurations("one", [{ name: "Haste", rounds: 1 }]),
      ),
    ]) {
      expect(ended.activeEffects).toEqual([]);
      expect(ended.conditions).toContainEqual({ name: "Incapacitated", source: "XPHB" });
      expect(ended.customConditions).toEqual([lethargy]);
    }
  });

  it("holds the classic lethargy as a custom condition alone, and never twice", () => {
    const classic = cast(state, { name: "Haste", source: "PHB" }, "Haste");
    const ended = effectEnded(classic, "Haste");
    expect(ended.conditions).toEqual([]);
    expect(ended.customConditions).toHaveLength(1);
    expect(
      effectEnded({ ...ended, activeEffects: classic.activeEffects }, "Haste").customConditions,
    ).toHaveLength(1);
  });

  it("leaves none where a cast restarts it or a rest ends it", () => {
    expect(cast(running, HASTE, "Haste").customConditions).toEqual([]);
    const derived = {
      ...sheet,
      hitPointMaximum: { computed: 30, manual: null, terms: [] },
      hitPointMaximumKeptBy: null,
      startableFeatures: [
        { name: "Haste", source: "XPHB", endsOn: [], rounds: 10, blockedBy: null },
      ],
    };
    const rested = restedState(
      { edition: "one" as const, houseRules: {}, inventory: [], overrides: {} },
      derived,
      running,
      "long",
    );
    expect(rested.activeEffects).toEqual([]);
    expect(rested.customConditions).toEqual([]);
  });
});

describe("an effect and a rest", () => {
  const definition = { edition: "one" as const, houseRules: {}, inventory: [], overrides: {} };
  const derived = {
    ...sheet,
    hitPointMaximum: { computed: 30, manual: null, terms: [] },
    hitPointMaximumKeptBy: null,
    startableFeatures: [
      { name: "Shield", source: "XPHB", endsOn: [], rounds: 1, blockedBy: null },
      { name: "Mage Armor", source: "XPHB", endsOn: [], lasts: "long" as const, blockedBy: null },
    ],
  };
  const both = cast(cast(state, SHIELD, "Shield", false, 1), MAGE_ARMOR, "Mage Armor", false, 1);

  it("ends on a long rest and ends all but an 8-hour spell on a short one", () => {
    expect(restedState(definition, derived, both, "long").activeEffects).toEqual([]);
    expect(restedState(definition, derived, both, "short").activeEffects).toEqual([
      { name: "Mage Armor", spell: MAGE_ARMOR },
    ]);
  });

  it("ends the concentration on a spell whose effect a short rest ended, and keeps it on one that stands", () => {
    const blessed = cast(state, BLESS, "Bless");
    const withBless = {
      ...derived,
      startableFeatures: [
        { name: "Bless", source: "XPHB", endsOn: [], rounds: 10, blockedBy: null },
        ...derived.startableFeatures,
      ],
    };
    expect(restedState(definition, withBless, blessed, "short")).toMatchObject({
      activeEffects: [],
      concentration: null,
    });
    const armored = cast(state, MAGE_ARMOR, "Mage Armor", true, 1);
    expect(restedState(definition, derived, armored, "short").concentration).toMatchObject({
      spell: MAGE_ARMOR,
    });
  });
});
