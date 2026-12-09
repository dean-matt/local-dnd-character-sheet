import { describe, expect, it } from "vitest";
import type { CharacterDerived } from "./characterDerived.ts";
import type { CharacterDefinition } from "./definition.ts";
import type { Mechanic } from "./featureMechanics.ts";
import { initiativeRegained, regainedState, regains } from "./regain.ts";
import { type CharacterState, defaultCharacterState } from "./state.ts";
import { definition } from "./test/vex.ts";

type Regain = CharacterDerived["regains"][number];

const SORCERER = { name: "Sorcerer", source: "PHB" };
const WARLOCK = { name: "Warlock", source: "PHB" };
const FIGHTER = { name: "Fighter", source: "PHB" };
const MONK = { name: "Monk", source: "PHB" };
const BARD = { name: "Bard", source: "PHB" };

const levelsOf = (
  owner: { name: string; source: string },
  count: number,
  subclass?: { name: string; source: string },
): CharacterDefinition => ({
  ...definition,
  feats: [],
  optionalFeatures: [],
  levels: Array.from({ length: count }, (_, index) => ({
    class: owner,
    ...(index === 0 && subclass ? { subclass } : {}),
  })),
});

const total = (value: number) => ({ computed: value, manual: null, terms: [] });

const sheet: Pick<
  CharacterDerived,
  "hitDice" | "spellSlots" | "pactSlots" | "classResources" | "limitedUses"
> = {
  hitDice: [],
  spellSlots: [],
  pactSlots: { level: 5, total: total(4) },
  classResources: [
    { class: SORCERER, key: "sorcery_points", maximum: total(20), resets: "long" },
  ] as CharacterDerived["classResources"],
  limitedUses: [
    {
      feature: { name: "Psionic Power", source: "TCE" },
      origin: "subclass",
      level: 3,
      key: "psi",
      count: 6,
      reset: "long",
    },
    {
      feature: { name: "Psionic Power", source: "TCE" },
      origin: "subclass",
      level: 3,
      key: "psi-regain",
      count: 1,
      reset: "short",
      part: "recovery",
    },
  ],
};

const state = (patch: Partial<CharacterState>): CharacterState => ({
  ...defaultCharacterState(),
  ...patch,
});

const first = (held: Regain[]) => held[0] as Regain;
const restoration = first(regains(levelsOf(SORCERER, 20)));
const master = first(regains(levelsOf(WARLOCK, 20)));
const psionic = first(regains(levelsOf(FIGHTER, 3, { name: "Psi Warrior", source: "TCE" })));

describe("regains", () => {
  it("gives each feature its regain from the level it arrives", () => {
    expect(regains(levelsOf(SORCERER, 19))).toEqual([]);
    expect(restoration).toEqual({
      feature: { name: "Sorcerous Restoration", source: "PHB" },
      usesKey: "feature|Sorcerer|PHB|||20|PHB|Sorcerous Restoration",
      class: SORCERER,
      target: "pool",
      pool: "sorcery_points",
      count: 4,
    });
    expect(master.target).toBe("pactSlots");
    expect(psionic).toMatchObject({ target: "uses", count: 1 });
  });
});

describe("a homebrew feat or optional feature's regain", () => {
  const FONT = { name: "Wellspring", source: "HB" };
  const BARGAIN = { name: "Patron's Bargain", source: "HB" };
  const held = regains({
    ...levelsOf(SORCERER, 3),
    feats: [{ ref: { homebrewId: "font" } }],
    optionalFeatures: [
      {
        ref: { homebrewId: "bargain" },
        featureType: "EI",
        grantedBy: { kind: "class", ref: WARLOCK },
      },
    ],
    homebrewFeatures: new Map([
      [
        "font",
        {
          ref: FONT,
          mechanics: [{ kind: "regain", target: "pool", pool: "sorcery_points", count: 2 }],
        },
      ],
      ["bargain", { ref: BARGAIN, mechanics: [{ kind: "regain", target: "pactSlots" }] }],
    ]),
  });

  it("restores the class pool or pact slots it names, as a catalog feature's does", () => {
    expect(held).toEqual([
      {
        feature: FONT,
        usesKey: "feat|HB|Wellspring",
        target: "pool",
        pool: "sorcery_points",
        count: 2,
      },
      { feature: BARGAIN, usesKey: "optionalFeature|HB|Patron's Bargain", target: "pactSlots" },
    ]);
    const spent = state({
      classResources: [{ class: SORCERER, key: "sorcery_points", maximum: 20, expended: 5 }],
      pactSlots: { level: 5, total: 4, expended: 3 },
    });
    const [font, bargain] = held as [Regain, Regain];
    expect(regainedState(sheet, spent, font)?.classResources[0]?.expended).toBe(3);
    expect(regainedState(sheet, spent, bargain)?.pactSlots?.expended).toBe(0);
  });

  it("restores its own uses or the uses of the option it names", () => {
    const LUCK = { name: "Lucky Streak", source: "HB" };
    const usesOf = (name: string, key: string) => ({
      feature: { name, source: "HB" },
      origin: "feat" as const,
      level: 1,
      key,
      count: 3,
      reset: "long" as const,
    });
    const [own, named] = regains({
      ...levelsOf(FIGHTER, 1),
      feats: [{ ref: { homebrewId: "luck" } }],
      homebrewFeatures: new Map([
        [
          "luck",
          {
            ref: LUCK,
            mechanics: [
              { kind: "regain", target: "uses", count: 1 },
              { kind: "regain", target: "uses", of: "Charm", count: 2 },
            ],
          },
        ],
      ]),
    }) as [Regain, Regain];
    const held = {
      ...sheet,
      limitedUses: [usesOf("Lucky Streak", "luck"), usesOf("Charm", "charm")],
    };
    const spent = state({
      featureUses: [
        { key: "luck", expended: 3 },
        { key: "charm", expended: 3 },
      ],
    });
    expect(regainedState(held, spent, own)?.featureUses).toContainEqual({
      key: "luck",
      expended: 2,
    });
    expect(regainedState(held, spent, named)?.featureUses).toContainEqual({
      key: "charm",
      expended: 1,
    });
  });

  it("regains on initiative from the first class's pool of that key", () => {
    const held = regains({
      ...levelsOf(MONK, 3),
      feats: [{ ref: { homebrewId: "calm" } }],
      homebrewFeatures: new Map([
        [
          "calm",
          {
            ref: { name: "Still Mind", source: "HB" },
            mechanics: [
              { kind: "regain", target: "pool", pool: "ki_points", count: 2, on: "initiative" },
            ],
          },
        ],
      ]),
    });
    const derived = {
      ...sheet,
      regains: held,
      classResources: [
        { class: MONK, key: "ki_points", maximum: total(3), resets: "short" },
      ] as CharacterDerived["classResources"],
    };
    const none = state({
      classResources: [{ class: MONK, key: "ki_points", maximum: 3, expended: 3 }],
    });
    const regained = initiativeRegained(derived, none);
    expect(regained.features).toEqual(["Still Mind"]);
    expect(regained.state.classResources[0]?.expended).toBe(1);
  });

  it("restores its own trait's uses, not those of a trait of the same name", () => {
    const twin = (usesKey: string, mechanics: Mechanic[]) => ({
      origin: "race" as const,
      ref: { name: "Keen Senses", source: "HB" },
      levels: 1,
      mechanics,
      usesKey,
    });
    const [subrace] = regains({
      ...levelsOf(FIGHTER, 1),
      homebrewGranted: [
        twin("race", []),
        twin("subrace", [{ kind: "regain", target: "uses", count: 1 }]),
      ],
    }) as [Regain];
    const usesOf = (key: string) => ({
      feature: { name: "Keen Senses", source: "HB" },
      origin: "race" as const,
      level: null,
      key,
      count: 2,
      reset: "long" as const,
    });
    const spent = state({
      featureUses: [
        { key: "race", expended: 2 },
        { key: "subrace", expended: 2 },
      ],
    });
    expect(
      regainedState({ ...sheet, limitedUses: [usesOf("race"), usesOf("subrace")] }, spent, subrace)
        ?.featureUses,
    ).toEqual([
      { key: "race", expended: 2 },
      { key: "subrace", expended: 1 },
    ]);
  });

  it("reports a homebrew race trait's regain as a feat's", () => {
    expect(
      regains({
        ...levelsOf(FIGHTER, 1),
        homebrewGranted: [
          {
            origin: "race",
            ref: { name: "Second Wind", source: "HB" },
            levels: 1,
            mechanics: [{ kind: "regain", target: "uses", count: 1 }],
            usesKey: "trait|HB|Second Wind",
          },
        ],
      }),
    ).toEqual([
      {
        feature: { name: "Second Wind", source: "HB" },
        usesKey: "trait|HB|Second Wind",
        target: "uses",
        count: 1,
      },
    ]);
  });
});

describe("regainedState", () => {
  it("lowers a pool's spent points by the count, never below none", () => {
    const pool = (expended: number) =>
      state({
        classResources: [{ class: SORCERER, key: "sorcery_points", maximum: 20, expended }],
      });
    expect(regainedState(sheet, pool(9), restoration)?.classResources[0]?.expended).toBe(5);
    expect(regainedState(sheet, pool(3), restoration)?.classResources[0]?.expended).toBe(0);
    expect(regainedState(sheet, pool(0), restoration)).toBeNull();
  });

  it("restores every expended pact slot", () => {
    const spent = state({ pactSlots: { level: 5, total: 4, expended: 3 } });
    expect(regainedState(sheet, spent, master)?.pactSlots?.expended).toBe(0);
    expect(regainedState(sheet, state({}), master)).toBeNull();
  });

  it("restores one use of the feature's main count, not its recovery part", () => {
    const spent = state({
      featureUses: [
        { key: "psi", expended: 4 },
        { key: "psi-regain", expended: 0 },
      ],
    });
    expect(regainedState(sheet, spent, psionic)?.featureUses).toContainEqual({
      key: "psi",
      expended: 3,
    });
    expect(regainedState(sheet, state({}), psionic)).toBeNull();
  });
});

describe("initiativeRegained", () => {
  const perfect = regains(levelsOf(MONK, 20));
  const relentless = regains(levelsOf(FIGHTER, 15, { name: "Battle Master", source: "PHB" }));
  const superior = regains(levelsOf(BARD, 20));
  const initiative = (held: Regain[], patch: Partial<CharacterDerived>) =>
    ({
      ...sheet,
      regains: held,
      classResources: [
        { class: MONK, key: "ki_points", maximum: total(20), resets: "short" },
        { class: FIGHTER, key: "superiority_dice", maximum: total(6), resets: "short" },
      ] as CharacterDerived["classResources"],
      limitedUses: [
        {
          feature: { name: "Bardic Inspiration", source: "PHB" },
          origin: "class",
          level: 1,
          key: "bardic",
          count: 4,
          reset: "long",
        },
      ],
      ...patch,
    }) as Parameters<typeof initiativeRegained>[0];

  it("records each as a regain on initiative", () => {
    expect(perfect).toEqual([
      {
        feature: { name: "Perfect Self", source: "PHB" },
        usesKey: "feature|Monk|PHB|||20|PHB|Perfect Self",
        class: MONK,
        target: "pool",
        pool: "ki_points",
        count: 4,
        on: "initiative",
      },
    ]);
    expect(relentless[0]).toMatchObject({ pool: "superiority_dice", count: 1, on: "initiative" });
    expect(superior[0]).toMatchObject({ target: "uses", of: "Bardic Inspiration", count: 1 });
  });

  it("regains 4 ki points when none remain, and nothing while any remain", () => {
    const none = state({
      classResources: [{ class: MONK, key: "ki_points", maximum: 20, expended: 20 }],
    });
    const some = state({
      classResources: [{ class: MONK, key: "ki_points", maximum: 20, expended: 19 }],
    });
    const derived = initiative(perfect, {});
    const regained = initiativeRegained(derived, none);
    expect(regained.features).toEqual(["Perfect Self"]);
    expect(regained.state.classResources[0]?.expended).toBe(16);
    expect(initiativeRegained(derived, some)).toEqual({ state: some, features: [] });
  });

  it("regains 1 superiority die when none remain", () => {
    const none = state({
      classResources: [{ class: FIGHTER, key: "superiority_dice", maximum: 6, expended: 6 }],
    });
    expect(
      initiativeRegained(initiative(relentless, {}), none).state.classResources[0]?.expended,
    ).toBe(5);
  });

  it("regains 1 use of Bardic Inspiration when none are left, and nothing while any are", () => {
    const derived = initiative(superior, {});
    const none = state({ featureUses: [{ key: "bardic", expended: 4 }] });
    expect(initiativeRegained(derived, none).state.featureUses).toContainEqual({
      key: "bardic",
      expended: 3,
    });
    const some = state({ featureUses: [{ key: "bardic", expended: 3 }] });
    expect(initiativeRegained(derived, some).features).toEqual([]);
  });

  it("regains 1 use of Fighting Spirit when none are left, from Samurai level 10", () => {
    const samurai = { name: "Samurai", source: "XGE" };
    const tireless = regains(levelsOf(FIGHTER, 10, samurai));
    expect(tireless).toEqual([
      {
        feature: { name: "Tireless Spirit", source: "XGE" },
        usesKey: "feature|Fighter|PHB|Samurai|XGE|10|XGE|Tireless Spirit",
        class: FIGHTER,
        target: "uses",
        of: "Fighting Spirit",
        count: 1,
        on: "initiative",
      },
    ]);
    expect(regains(levelsOf(FIGHTER, 9, samurai))).toEqual([]);
    const fightingSpirit = {
      feature: { name: "Fighting Spirit", source: "XGE" },
      origin: "subclass" as const,
      level: 3,
      key: "fighting-spirit",
      count: 3,
      reset: "long" as const,
    };
    const derived = initiative(tireless, { limitedUses: [fightingSpirit] });
    const none = state({ featureUses: [{ key: "fighting-spirit", expended: 3 }] });
    const regained = initiativeRegained(derived, none);
    expect(regained.features).toEqual(["Tireless Spirit"]);
    expect(regained.state.featureUses).toContainEqual({ key: "fighting-spirit", expended: 2 });
    const some = state({ featureUses: [{ key: "fighting-spirit", expended: 2 }] });
    expect(initiativeRegained(derived, some)).toEqual({ state: some, features: [] });
    expect(initiativeRegained(initiative([], { limitedUses: [fightingSpirit] }), none)).toEqual({
      state: none,
      features: [],
    });
  });

  it("leaves a regain made on a use to the feature's button", () => {
    const spent = state({
      classResources: [{ class: SORCERER, key: "sorcery_points", maximum: 20, expended: 20 }],
    });
    expect(initiativeRegained({ ...sheet, regains: [restoration] }, spent).features).toEqual([]);
  });
});
