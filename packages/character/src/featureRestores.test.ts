import { describe, expect, it } from "vitest";
import { classResourcePools } from "./classResources.ts";
import type { CharacterDefinition } from "./definition.ts";
import {
  featureHitDieConditions,
  featureHitDieFloor,
  featureRestores,
  poolDiceLeft,
  poolDiceSpent,
  type RestoreSheet,
  restoredState,
  restoreFor,
} from "./featureRestores.ts";
import { defaultCharacterState } from "./state.ts";
import { definition } from "./test/vex.ts";

const character = (extra: Partial<CharacterDefinition>): CharacterDefinition => ({
  ...definition,
  feats: [],
  optionalFeatures: [],
  ...extra,
});

const levelsOf = (
  className: string,
  source: string,
  count: number,
  subclass?: { name: string; source: string },
) =>
  character({
    levels: Array.from({ length: count }, (_, index) => ({
      class: { name: className, source },
      ...(index === 0 && subclass ? { subclass } : {}),
    })),
  });

const SHEET: RestoreSheet = {
  column: (key) => (key === "martial_arts" ? "1d8" : undefined),
  die: () => undefined,
  modifier: (ability) => ({ str: 0, dex: 2, con: 1, int: 0, wis: 3, cha: 4 })[ability],
  proficiency: 3,
  hitPointMaximum: 61,
};

type Restore = Parameters<typeof restoreFor>[0];

const restoresOf = (held: CharacterDefinition, name: string, sheet = SHEET) =>
  featureRestores(held, sheet).filter(({ feature }) => feature.name === name);

describe("featureRestores", () => {
  it("rolls Second Wind's d10 plus the fighter level", () => {
    expect(restoresOf(levelsOf("Fighter", "PHB", 5), "Second Wind")).toEqual([
      {
        feature: { name: "Second Wind", source: "PHB" },
        kind: "heal",
        dice: "1d10",
        bonus: 5,
        others: false,
      },
    ]);
  });

  it("gives Preserve Life five times the cleric level, to other creatures", () => {
    const life = levelsOf("Cleric", "PHB", 4, { name: "Life Domain", source: "PHB" });
    expect(restoresOf(life, "Channel Divinity: Preserve Life")).toMatchObject([
      { kind: "heal", dice: null, bonus: 20, others: true },
    ]);
  });

  it("lets Hand of Healing, Land's Aid and 2024 Preserve Life land on the character", () => {
    const mercy = levelsOf("Monk", "PHB", 3, { name: "Way of Mercy", source: "TCE" });
    expect(restoresOf(mercy, "Hand of Healing")).toMatchObject([{ kind: "heal", others: false }]);
    const life = levelsOf("Cleric", "XPHB", 3, { name: "Life Domain", source: "XPHB" });
    expect(restoresOf(life, "Preserve Life")).toMatchObject([{ kind: "heal", others: false }]);
    const land = levelsOf("Druid", "XPHB", 3, { name: "Circle of the Land", source: "XPHB" });
    expect(restoresOf(land, "Land's Aid")).toMatchObject([{ kind: "heal", others: false }]);
    const classic = levelsOf("Cleric", "PHB", 2, { name: "Life Domain", source: "PHB" });
    expect(restoresOf(classic, "Channel Divinity: Preserve Life")).toMatchObject([
      { kind: "heal", others: true },
    ]);
  });

  it("scales Fighting Spirit's temporary hit points and Divine Spark's dice by class level", () => {
    const samurai = (level: number) =>
      levelsOf("Fighter", "PHB", level, { name: "Samurai", source: "XGE" });
    expect(restoresOf(samurai(9), "Fighting Spirit")).toMatchObject([
      { kind: "tempHp", dice: null, bonus: 5 },
    ]);
    expect(restoresOf(samurai(15), "Fighting Spirit")).toMatchObject([{ bonus: 15 }]);
    expect(restoresOf(levelsOf("Cleric", "XPHB", 13), "Divine Spark")).toMatchObject([
      { dice: "3d8", bonus: 3, others: true },
    ]);
  });

  it("gives Defensive Field the artificer level, replacing the temporary hit points held", () => {
    const armorer = levelsOf("Artificer", "TCE", 5, { name: "Armorer", source: "TCE" });
    const [field] = restoresOf(armorer, "Defensive Field");
    expect(field).toMatchObject({ kind: "tempHp", dice: null, bonus: 5, replaces: true });
    expect(restoresOf(armorer, "Arcane Ward")).toEqual([]);
  });

  it("rolls the Martial Arts die the class table prints, and none where it prints none", () => {
    const monk = levelsOf("Monk", "XPHB", 6, {
      name: "Warrior of the Open Hand",
      source: "XPHB",
    });
    expect(restoresOf(monk, "Wholeness of Body")).toMatchObject([{ dice: "1d8", bonus: 3 }]);
    expect(restoresOf(monk, "Uncanny Metabolism")).toMatchObject([{ dice: "1d8", bonus: 6 }]);
    expect(restoresOf(monk, "Uncanny Metabolism", { ...SHEET, column: () => undefined })).toEqual(
      [],
    );
  });

  it("adds the Charisma modifier to the warlock level for Dark One's Blessing", () => {
    const fiend = levelsOf("Warlock", "PHB", 3, { name: "The Fiend", source: "PHB" });
    expect(restoresOf(fiend, "Dark One's Blessing")).toMatchObject([
      { kind: "tempHp", dice: null, bonus: 7, on: "zeroHp" },
    ]);
  });

  it("restores half the hit point maximum the sheet shows, rounded down", () => {
    const soul = levelsOf("Sorcerer", "PHB", 18, { name: "Divine Soul", source: "XGE" });
    expect(restoresOf(soul, "Unearthly Recovery")).toMatchObject([
      { kind: "heal", dice: null, bonus: 30, others: false },
    ]);
  });

  it("adds the proficiency bonus to Quickened Healing, under the optional class features rule", () => {
    const monk = levelsOf("Monk", "PHB", 4);
    expect(restoresOf(monk, "Quickened Healing")).toEqual([]);
    const optional = { ...monk, houseRules: { optionalClassFeatures: true } };
    expect(restoresOf(optional, "Quickened Healing")).toMatchObject([
      { kind: "heal", dice: "1d8", bonus: 3 },
    ]);
  });

  it("gives other creatures Balm of Peace's healing and Mantle of Inspiration's temporary hit points", () => {
    const peace = levelsOf("Cleric", "XPHB", 3, { name: "Peace Domain", source: "TCE" });
    expect(restoresOf(peace, "Channel Divinity: Balm of Peace")).toMatchObject([
      { kind: "heal", dice: "2d6", bonus: 3, others: true },
    ]);
    const glamour = levelsOf("Bard", "PHB", 10, { name: "College of Glamour", source: "XGE" });
    expect(restoresOf(glamour, "Mantle of Inspiration")).toMatchObject([
      { kind: "tempHp", dice: null, bonus: 11, others: true },
    ]);
  });

  it("gives Symbiotic Entity four temporary hit points per druid level", () => {
    const spores = levelsOf("Druid", "PHB", 3, { name: "Circle of Spores", source: "TCE" });
    expect(restoresOf(spores, "Symbiotic Entity")).toMatchObject([
      { kind: "tempHp", dice: null, bonus: 12 },
    ]);
  });

  it("adds the Charisma modifier to the character's total level for Inspiring Leader", () => {
    const leader = character({
      levels: [
        { class: { name: "Fighter", source: "PHB" } },
        { class: { name: "Fighter", source: "PHB" } },
        { class: { name: "Wizard", source: "PHB" } },
      ],
      feats: [{ ref: { name: "Inspiring Leader", source: "PHB" } }],
    });
    expect(restoresOf(leader, "Inspiring Leader")).toMatchObject([
      { kind: "tempHp", dice: null, bonus: 7, others: false },
    ]);
  });

  it("keeps a negative modifier's penalty where the feature records no minimum", () => {
    const leader = character({
      levels: [
        { class: { name: "Fighter", source: "PHB" } },
        { class: { name: "Fighter", source: "PHB" } },
        { class: { name: "Wizard", source: "PHB" } },
      ],
      feats: [{ ref: { name: "Inspiring Leader", source: "PHB" } }],
    });
    expect(restoresOf(leader, "Inspiring Leader", { ...SHEET, modifier: () => -5 })).toMatchObject([
      { kind: "tempHp", bonus: -2 },
    ]);
  });

  it("gives a Half-Orc's Relentless Endurance 1 hit point", () => {
    const orc = character({ race: { name: "Half-Orc", source: "PHB" }, subrace: undefined });
    expect(restoresOf(orc, "Relentless Endurance")).toMatchObject([
      { kind: "heal", dice: null, bonus: 1 },
    ]);
  });
});

describe("the healing feats and the Genie warlock", () => {
  const took = (name: string, source: string) => character({ feats: [{ ref: { name, source } }] });

  it.each(["TCE", "XPHB"])(
    "records no restore for Chef from %s, whose food is stated",
    (source) => {
      expect(restoresOf(took("Chef", source), "Chef")).toEqual([]);
    },
  );

  it("adds a target's Hit Dice to Healer's 1d6 + 4", () => {
    const [healer] = restoresOf(took("Healer", "PHB"), "Healer");
    expect(healer).toMatchObject({
      kind: "heal",
      dice: "1d6",
      bonus: 4,
      others: true,
      per: { unit: "targetHitDie" },
    });
    if (!healer) throw new Error("Healer restores nothing");
    expect(restoreFor(healer, 7)).toEqual({ dice: "1d6", bonus: 11 });
  });

  it("records Sanctuary Vessel's bonus under the vessel, not as a restore", () => {
    const genie = levelsOf("Warlock", "PHB", 10, { name: "The Genie", source: "TCE" });
    expect(restoresOf(genie, "Sanctuary Vessel")).toEqual([]);
    expect(featureHitDieConditions(genie, SHEET)).toEqual([
      {
        feature: { name: "Sanctuary Vessel", source: "TCE" },
        when: "vessel",
        floor: 0,
        dice: null,
        bonus: 3,
        temporary: 0,
      },
    ]);
    expect(
      featureHitDieConditions(
        levelsOf("Warlock", "PHB", 9, { name: "The Genie", source: "TCE" }),
        SHEET,
      ),
    ).toEqual([]);
  });
});

describe("featureHitDieConditions", () => {
  const took = (...names: [string, string][]) =>
    character({ feats: names.map(([name, source]) => ({ ref: { name, source } })) });

  it("records Dwarven Fortitude's minimum of 1 under the Dodge action", () => {
    expect(featureHitDieConditions(took(["Dwarven Fortitude", "XGE"]), SHEET)).toEqual([
      {
        feature: { name: "Dwarven Fortitude", source: "XGE" },
        when: "dodge",
        floor: 1,
        dice: null,
        bonus: 0,
        temporary: 0,
      },
    ]);
  });

  it.each(["TCE", "XPHB"])(
    "records Chef's extra 1d8 and proficiency-bonus temporary hit points under the meal from %s",
    (source) => {
      expect(featureHitDieConditions(took(["Chef", source]), SHEET)).toEqual([
        {
          feature: { name: "Chef", source },
          when: "meal",
          floor: 0,
          dice: "1d8",
          bonus: 0,
          temporary: 3,
        },
      ]);
    },
  );

  it("records nothing for a character with none", () => {
    expect(featureHitDieConditions(took(), SHEET)).toEqual([]);
  });
});

describe("featureHitDieFloor", () => {
  const took = (...names: [string, string][]) =>
    character({ feats: names.map(([name, source]) => ({ ref: { name, source } })) });

  it("is twice the Constitution modifier for Durable, at least 2", () => {
    expect(featureHitDieFloor(took(["Durable", "PHB"]), 3)).toBe(6);
    expect(featureHitDieFloor(took(["Durable", "PHB"]), 0)).toBe(2);
  });

  it("is 0 for Dwarven Fortitude, whose minimum holds only while taking Dodge, and for none", () => {
    expect(featureHitDieFloor(took(["Dwarven Fortitude", "XGE"]), 3)).toBe(0);
    expect(featureHitDieFloor(took(["Dwarven Fortitude", "XGE"], ["Durable", "PHB"]), 2)).toBe(4);
    expect(featureHitDieFloor(took(), 3)).toBe(0);
  });
});

describe("restores the player scales", () => {
  const moon = levelsOf("Druid", "PHB", 2, { name: "Circle of the Moon", source: "PHB" });

  it("heals 1d8 for each level of the slot Combat Wild Shape expends", () => {
    const [restore] = restoresOf(moon, "Combat Wild Shape");
    expect(restore).toMatchObject({
      kind: "heal",
      dice: "1d8",
      bonus: 0,
      per: { unit: "slotLevel" },
    });
    expect(restoreFor(restore as Restore, 3)).toEqual({ dice: "3d8", bonus: 0 });
  });

  it("heals Grim Harvest twice the killing spell's level, three times for a Necromancy spell", () => {
    const necromancer = levelsOf("Wizard", "PHB", 2, {
      name: "School of Necromancy",
      source: "PHB",
    });
    const [restore] = restoresOf(necromancer, "Grim Harvest");
    expect(restore).toMatchObject({
      kind: "heal",
      dice: null,
      bonus: 2,
      on: "spellKill",
      per: { unit: "spellLevel", necromancy: 3 },
    });
    expect(restoreFor(restore as Restore, 3)).toEqual({ dice: null, bonus: 6 });
    expect(restoreFor(restore as Restore, 3, true)).toEqual({ dice: null, bonus: 9 });
  });

  it("gives Call the Hunt five temporary hit points for each creature, up to the Constitution modifier", () => {
    const beast = levelsOf("Barbarian", "PHB", 14, { name: "Path of the Beast", source: "TCE" });
    const [restore] = restoresOf(beast, "Call the Hunt");
    expect(restore).toMatchObject({ kind: "tempHp", dice: null, bonus: 5 });
    expect(restore?.per).toEqual({ unit: "creature", most: 1 });
    expect(restoreFor(restore as Restore, 1)).toEqual({ dice: null, bonus: 5 });
    const strong = restoresOf(beast, "Call the Hunt", {
      ...SHEET,
      modifier: () => 4,
    });
    expect(strong[0]?.per?.most).toBe(4);
    expect(restoreFor(strong[0] as Restore, 3)).toEqual({ dice: null, bonus: 15 });
  });

  it("gives Healing Light a d6 for each die spent, up to the Charisma modifier", () => {
    const celestial = levelsOf("Warlock", "PHB", 1, { name: "The Celestial", source: "XGE" });
    const [restore] = restoresOf(celestial, "Healing Light");
    expect(restore).toMatchObject({ kind: "heal", dice: "1d6", others: true });
    expect(restore?.per).toEqual({ unit: "die", most: 4, pool: "healing_light" });
    expect(restoreFor(restore as Restore, 3)).toEqual({ dice: "3d6", bonus: 0 });
  });

  it("gives Balm of the Summer Court a d6 and a temporary hit point for each die, up to half the druid level", () => {
    const dreams = levelsOf("Druid", "PHB", 6, { name: "Circle of Dreams", source: "XGE" });
    const balm = restoresOf(dreams, "Balm of the Summer Court");
    expect(balm).toMatchObject([
      { kind: "heal", dice: "1d6", bonus: 0, per: { unit: "die", most: 3, pool: "fey_energy" } },
      { kind: "tempHp", dice: null, bonus: 1, per: { unit: "die", most: 3, pool: "fey_energy" } },
    ]);
    expect(restoreFor(balm[1] as Restore, 3)).toEqual({ dice: null, bonus: 3 });
    const first = levelsOf("Druid", "PHB", 2, { name: "Circle of Dreams", source: "XGE" });
    expect(restoresOf(first, "Balm of the Summer Court")[0]?.per?.most).toBe(1);
  });

  it("shows Inspiring Smite's temporary hit points and Clockwork Cavalcade's 100 hit points for another creature", () => {
    const glory = levelsOf("Paladin", "PHB", 5, { name: "Oath of Glory", source: "TCE" });
    expect(restoresOf(glory, "Inspiring Smite")).toMatchObject([
      { kind: "tempHp", dice: "2d8", bonus: 5, others: true },
    ]);
    const clockwork = levelsOf("Sorcerer", "PHB", 18, { name: "Clockwork Soul", source: "TCE" });
    expect(restoresOf(clockwork, "Clockwork Cavalcade")).toMatchObject([
      { kind: "heal", dice: null, bonus: 100, others: true },
    ]);
  });

  it("shows another creature the temporary hit points of Tundra and the Experimental Elixir's healing", () => {
    const int = { ...SHEET, modifier: (ability: string) => (ability === "int" ? 3 : 0) };
    const storm = (count: number) =>
      levelsOf("Barbarian", "PHB", count, { name: "Path of the Storm Herald", source: "XGE" });
    expect(restoresOf(storm(5), "Tundra")).toMatchObject([
      { kind: "tempHp", dice: null, bonus: 3, others: true },
    ]);
    expect([3, 5, 10, 15, 20].map((level) => restoresOf(storm(level), "Tundra")[0]?.bonus)).toEqual(
      [2, 3, 4, 5, 6],
    );
    // The record is held for every Storm Herald; the Features row filters by the chosen environment.
    expect(restoresOf(storm(3), "Tundra")).toHaveLength(1);
    const alchemist = levelsOf("Artificer", "TCE", 3, { name: "Alchemist", source: "TCE" });
    expect(restoresOf(alchemist, "Experimental Elixir", int)).toMatchObject([
      { kind: "heal", dice: "2d4", bonus: 3, others: true },
    ]);
  });

  describe("the Eldritch Cannon built", () => {
    const feature = {
      name: "Eldritch Cannon",
      source: "TCE",
      className: "Artificer",
      classSource: "TCE",
      subclass: { shortName: "Artillerist", source: "TCE" },
      level: 3,
    };
    const artillerist = (option?: string) =>
      character({
        ...levelsOf("Artificer", "TCE", 3, { name: "Artillerist", source: "TCE" }),
        featureChoices: option ? [{ feature, options: [], picks: { option: [option] } }] : [],
      });
    const modifier = (int: number) => ({ ...SHEET, modifier: () => int });

    it("shows the Protector's amount only when the Protector is built", () => {
      expect(restoresOf(artillerist("protector"), "Eldritch Cannon", modifier(3))).toMatchObject([
        { kind: "tempHp", dice: "1d8", bonus: 3, others: true },
      ]);
      expect(restoresOf(artillerist("flamethrower"), "Eldritch Cannon")).toEqual([]);
      expect(restoresOf(artillerist("force ballista"), "Eldritch Cannon")).toEqual([]);
      expect(restoresOf(artillerist(), "Eldritch Cannon")).toEqual([]);
    });

    it("takes at least +1 for the Intelligence modifier", () => {
      const bonusAt = (int: number) =>
        restoresOf(artillerist("protector"), "Eldritch Cannon", modifier(int))[0]?.bonus;
      expect([bonusAt(-1), bonusAt(0), bonusAt(1), bonusAt(3)]).toEqual([1, 1, 1, 3]);
    });
  });

  describe("the Spirit Totem summoned", () => {
    const feature = {
      name: "Spirit Totem",
      source: "XGE",
      className: "Druid",
      classSource: "PHB",
      subclass: { shortName: "Shepherd", source: "XGE" },
      level: 2,
    };
    const shepherd = (option?: string) =>
      character({
        ...levelsOf("Druid", "PHB", 6, { name: "Circle of the Shepherd", source: "XGE" }),
        featureChoices: option ? [{ feature, options: [], picks: { option: [option] } }] : [],
      });

    it("shows the bear's 5 plus the druid level, and nothing for another spirit or none", () => {
      expect(restoresOf(shepherd("bear"), "Spirit Totem")).toMatchObject([
        { kind: "tempHp", dice: null, bonus: 11, others: true },
      ]);
      expect(restoresOf(shepherd("bear"), "Spirit Totem")[0]?.on).toBeFalsy();
      expect(restoresOf(shepherd("hawk"), "Spirit Totem")).toEqual([]);
      expect(restoresOf(shepherd("unicorn"), "Spirit Totem")).toEqual([]);
      expect(restoresOf(shepherd(), "Spirit Totem")).toEqual([]);
    });
  });

  it("shows Master Transmuter as restoring all of another creature's hit points", () => {
    const transmuter = levelsOf("Wizard", "PHB", 14, {
      name: "School of Transmutation",
      source: "PHB",
    });
    expect(restoresOf(transmuter, "Master Transmuter")).toMatchObject([
      { kind: "heal", dice: null, bonus: 0, others: true, all: true },
    ]);
  });

  it("gives another creature Rally's superiority die plus the Charisma modifier", () => {
    const rally = { ref: { name: "Rally", source: "PHB" }, featureType: "MV:B" } as never;
    const adept = character({ optionalFeatures: [rally] });
    expect(restoresOf(adept, "Rally")).toMatchObject([
      { kind: "tempHp", dice: "1d6", bonus: 4, others: true },
    ]);
    const master = restoresOf(adept, "Rally", { ...SHEET, die: () => 10 });
    expect(master).toMatchObject([{ dice: "1d10" }]);
  });

  it("restores nothing from Tomb of Levistus without a warlock level", () => {
    const tomb = { ref: { name: "Tomb of Levistus", source: "XGE" }, featureType: "EI" } as never;
    const fighter = character({
      levels: [{ class: { name: "Fighter", source: "PHB" } }],
      optionalFeatures: [tomb],
    });
    expect(restoresOf(fighter, "Tomb of Levistus")).toEqual([]);
  });

  it("gives ten temporary hit points for each warlock level from Tomb of Levistus, whatever the other classes", () => {
    const tomb = { ref: { name: "Tomb of Levistus", source: "XGE" }, featureType: "EI" } as never;
    const multi = character({
      levels: [
        ...Array.from({ length: 3 }, () => ({ class: { name: "Warlock", source: "PHB" } })),
        ...Array.from({ length: 2 }, () => ({ class: { name: "Fighter", source: "PHB" } })),
      ],
      optionalFeatures: [tomb],
    });
    expect(restoresOf(multi, "Tomb of Levistus")).toMatchObject([
      { kind: "tempHp", dice: null, bonus: 30, others: false },
    ]);
  });
});

describe("restoredState", () => {
  const derived = { hitPointMaximum: { computed: 30, manual: null, terms: [] } };
  const at = (current: number | null, temporary: number) => ({
    ...defaultCharacterState(),
    hitPoints: { current, temporary },
  });
  const heal = { kind: "heal", others: false } as const;
  const temp = { kind: "tempHp", others: false } as const;

  it("heals up to the maximum, and at least 1", () => {
    expect(restoredState(derived, at(10, 0), heal, 8)).toEqual({
      state: at(18, 0),
      amount: 8,
    });
    expect(restoredState(derived, at(25, 0), heal, 8).state.hitPoints.current).toBeNull();
    expect(restoredState(derived, at(0, 0), heal, -2)).toMatchObject({
      state: at(1, 0),
      amount: 1,
    });
  });

  it("heals a Wild Shape form with counted hit points, leaving the character's own", () => {
    const wolf = { name: "Wolf", source: "MM", hitPoints: { current: 3, maximum: 11 } };
    const { state } = restoredState(derived, { ...at(10, 0), wildShape: wolf }, heal, 5);
    expect(state.wildShape?.hitPoints).toEqual({ current: 8, maximum: 11 });
    expect(state.hitPoints).toEqual({ current: 10, temporary: 0 });
  });

  it("sets a replacing restore's temporary hit points over a higher amount", () => {
    const replacing = { kind: "tempHp", others: false, replaces: true } as const;
    expect(restoredState(derived, at(10, 9), replacing, 4).state).toEqual(at(10, 4));
  });

  it("keeps the higher of the old and new temporary hit points", () => {
    expect(restoredState(derived, at(10, 3), temp, 7).state).toEqual(at(10, 7));
    expect(restoredState(derived, at(10, 9), temp, 7).state).toEqual(at(10, 9));
  });

  it("leaves the state alone for a restore on another creature", () => {
    const state = at(10, 0);
    expect(restoredState(derived, state, { ...heal, others: true }, 20)).toEqual({
      state,
      amount: 20,
    });
    expect(restoredState(derived, state, { ...temp, others: true }, 8).state).toEqual(state);
  });
});

describe("the dice a restore spends from its pool", () => {
  const poolsOf = (held: CharacterDefinition) =>
    classResourcePools(held, { classResources: new Map() });
  const sheetOf = (held: CharacterDefinition) => ({
    hitDice: [],
    spellSlots: [],
    pactSlots: null,
    classResources: poolsOf(held),
  });

  it("sizes the Healing Light pool at one more than the warlock level, and Balm's at the druid level", () => {
    const celestial = (level: number) =>
      poolsOf(levelsOf("Warlock", "PHB", level, { name: "The Celestial", source: "XGE" })).map(
        ({ key, maximum }) => [key, maximum?.computed],
      );
    expect(celestial(1)).toContainEqual(["healing_light", 2]);
    expect(celestial(7)).toContainEqual(["healing_light", 8]);
    expect(celestial(20)).toContainEqual(["healing_light", 21]);
    const dreams = levelsOf("Druid", "PHB", 5, { name: "Circle of Dreams", source: "XGE" });
    expect(poolsOf(dreams).map(({ key, maximum }) => [key, maximum?.computed])).toEqual([
      ["fey_energy", 5],
    ]);
  });

  it("spends the dice rolled and holds the rest", () => {
    const held = levelsOf("Warlock", "PHB", 3, { name: "The Celestial", source: "XGE" });
    const derived = sheetOf(held);
    const spent = poolDiceSpent(derived, defaultCharacterState(), "healing_light", 3);
    expect(poolDiceLeft(derived, defaultCharacterState(), "healing_light")).toBe(4);
    expect(poolDiceLeft(derived, spent, "healing_light")).toBe(1);
  });

  it("holds no dice for a pool the sheet lacks", () => {
    expect(
      poolDiceLeft(sheetOf(levelsOf("Fighter", "PHB", 3)), defaultCharacterState(), "fey_energy"),
    ).toBe(0);
  });
});
