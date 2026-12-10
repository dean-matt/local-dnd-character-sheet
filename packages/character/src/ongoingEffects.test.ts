import { describe, expect, it } from "vitest";
import { armorClassEffects } from "./armorClassEffects.ts";
import type { CharacterDefinition } from "./definition.ts";
import { encounterEnded, roundAdvanced } from "./encounter.ts";
import { speedWithFeats } from "./featEffects.ts";
import { featureStrike } from "./featureAttacks.ts";
import { featureLimitedUses } from "./featureLimitedUses.ts";
import type { Mechanic } from "./featureMechanics.ts";
import { featureMechanicsSchema } from "./featureMechanics.ts";
import { featureRolls } from "./featureRolls.ts";
import { type HoldsFeatures, startableFeatures } from "./heldFeatures.ts";
import {
  effectBlockedBy,
  effectDurations,
  effectEnded,
  effectRoundsLeft,
  effectRunning,
  effectStarted,
  effectsEndedBy,
  effectsGone,
  VEX,
} from "./ongoingEffects.ts";
import type { Ability } from "./refs.ts";
import { definition, state } from "./test/vex.ts";

type Holder = CharacterDefinition & { started?: ReadonlySet<string> };

const levelled = (
  [className, classSource]: [string, string],
  count: number,
  subclass: { name: string; source: string },
  started: string[] = [],
): Holder => ({
  ...definition,
  feats: [],
  optionalFeatures: [],
  levels: Array.from({ length: count }, (_, index) => ({
    class: { name: className, source: classSource },
    ...(index === 0 && { subclass }),
  })),
  started: new Set(started),
});

const bladesinger = (started: string[] = []) =>
  levelled(["Wizard", "PHB"], 2, { name: "Bladesinging", source: "TCE" }, started);

const modifiers =
  (scores: Partial<Record<Ability, number>>) =>
  (ability: Ability): number =>
    scores[ability] ?? 0;

const STANCE = {
  armor: "none" as const,
  shield: false,
  meleeWeapons: 0,
  dexterityScore: 14,
  modifierOf: modifiers({ int: 3 }),
};

describe("effectStarted and effectEnded", () => {
  it("adds the effect once and removes it without touching another", () => {
    const calm = { activeEffects: [{ name: "Rage" }] };
    const started = effectStarted(calm, "Bladesong");
    expect(started.activeEffects).toEqual([{ name: "Rage" }, { name: "Bladesong" }]);
    expect(effectStarted(started, "Bladesong")).toBe(started);
    expect(effectRunning(started, "Bladesong")).toBe(true);
    expect(effectEnded(started, "Bladesong")).toEqual(calm);
  });
});

describe("effectBlockedBy", () => {
  const bladesong = ["incapacitated", "medium", "heavy", "shield"] as const;

  it("refuses a start in armor of a category that ends the effect", () => {
    expect(effectBlockedBy(bladesong, ["medium", undefined])).toBe("Medium armor is worn.");
    expect(effectBlockedBy(bladesong, ["light", "shield"])).toBe("A shield is equipped.");
  });

  it("allows a start in other armor, or with no armor that ends it", () => {
    expect(effectBlockedBy(bladesong, ["light", undefined])).toBeNull();
    expect(effectBlockedBy(["incapacitated"], ["heavy", "shield"])).toBeNull();
  });
});

describe("a started feature's mechanics", () => {
  it("lists Bladesong as startable, counting its uses by the proficiency bonus", () => {
    expect(startableFeatures(bladesinger())).toEqual([
      {
        name: "Bladesong",
        source: "TCE",
        endsOn: ["incapacitated", "medium", "heavy", "shield"],
        rounds: 10,
      },
    ]);
    const uses = featureLimitedUses(bladesinger(), (term) => (term === "proficiency" ? 2 : 0));
    expect(uses.find(({ feature }) => feature.name === "Bladesong")?.count).toBe(2);
  });

  it("adds Bladesong's Intelligence to AC, at least +1, only while it runs", () => {
    expect(armorClassEffects(bladesinger(), STANCE).bonus).toEqual([]);
    expect(armorClassEffects(bladesinger(["Bladesong"]), STANCE).bonus).toEqual([
      expect.objectContaining({ label: "Bladesong (Intelligence)", value: 3 }),
    ]);
    const dull = { ...STANCE, modifierOf: modifiers({ int: -1 }) };
    expect(armorClassEffects(bladesinger(["Bladesong"]), dull).bonus[0]?.value).toBe(1);
  });

  it("raises the walk by 10 feet and gives advantage on Acrobatics while Bladesong runs", () => {
    expect(speedWithFeats({ walk: 30 }, bladesinger(), undefined).speed.walk).toBe(30);
    expect(speedWithFeats({ walk: 30 }, bladesinger(["Bladesong"]), undefined).speed.walk).toBe(40);
    expect(featureRolls(bladesinger(), modifiers({ int: 3 }), false).effects).toEqual([]);
    expect(featureRolls(bladesinger(["Bladesong"]), modifiers({ int: 3 }), false).effects).toEqual([
      expect.objectContaining({ source: "Bladesong", mode: "advantage", target: "acrobatics" }),
    ]);
  });

  it("gives Dragon Wings' flying speed only while the wings are out", () => {
    const sorcerer = (started: string[] = []) =>
      levelled(["Sorcerer", "PHB"], 14, { name: "Draconic Bloodline", source: "PHB" }, started);
    const sorcerer24 = (started: string[] = []) =>
      levelled(["Sorcerer", "XPHB"], 14, { name: "Draconic Sorcery", source: "XPHB" }, started);
    expect(speedWithFeats({ walk: 30 }, sorcerer(), undefined).speed.fly).toBeUndefined();
    const winged = speedWithFeats({ walk: 30 }, sorcerer(["Dragon Wings"]), undefined);
    expect(winged.matches).toEqual([expect.objectContaining({ mode: "fly" })]);
    expect(speedWithFeats({ walk: 30 }, sorcerer24(["Dragon Wings"]), undefined).speed.fly).toBe(
      60,
    );
  });

  it("offers Sacred Weapon's Charisma on weapon attacks, at least +1, only while it runs", () => {
    const paladin = (started: string[] = []) =>
      levelled(["Paladin", "PHB"], 3, { name: "Oath of Devotion", source: "PHB" }, started);
    const strike = { weapon: { kind: "melee" as const }, proficient: true, alone: false };
    expect(featureStrike(paladin(), strike, modifiers({ cha: 3 })).options).toEqual([]);
    const running = paladin(["Sacred Weapon"]);
    expect(featureStrike(running, strike, modifiers({})).options).toEqual([
      expect.objectContaining({ source: "Sacred Weapon", attack: 1, damage: 0 }),
    ]);
    expect(
      featureStrike(running, { proficient: true, alone: false }, modifiers({})).options,
    ).toEqual([]);
  });
});

describe("featureMechanicsSchema", () => {
  it("refuses a mechanic held while active on a feature with no effect to start", () => {
    const entry = {
      ref: { name: "Steady", source: "PHB" },
      mechanics: [{ kind: "speed", bonus: 10, while: "active" }],
    };
    expect(featureMechanicsSchema.safeParse(entry).success).toBe(false);
    entry.mechanics.push({ kind: "active" } as never);
    expect(featureMechanicsSchema.safeParse(entry).success).toBe(true);
  });
});

describe("an effect with a duration in rounds", () => {
  const durations = effectDurations("classic", [{ name: "Bladesong", rounds: 10 }]);
  const fighting = { ...state, activeEffects: [], encounter: { round: 3, initiative: null } };

  it("counts the rounds left from the round it began in, and ends when they run out", () => {
    const started = effectStarted(fighting, "Bladesong");
    expect(started.activeEffects).toEqual([{ name: "Bladesong", round: 3 }]);
    expect(effectRoundsLeft(started, "Bladesong", 10)).toBe(10);
    const nearly = { ...started, encounter: { round: 12, initiative: null } };
    expect(effectRoundsLeft(nearly, "Bladesong", 10)).toBe(1);
    expect(roundAdvanced(nearly, durations).activeEffects).toEqual([]);
    expect(
      roundAdvanced({ ...nearly, encounter: { round: 11, initiative: null } }, durations)
        .activeEffects,
    ).toHaveLength(1);
  });

  it("ends a rage by its edition's rounds, and never ends one started outside an encounter", () => {
    const raging = {
      ...effectStarted(fighting, "Rage"),
      encounter: { round: 13, initiative: null },
    };
    expect(roundAdvanced(raging, durations).activeEffects).toEqual([]);
    expect(roundAdvanced(raging, effectDurations("one", [])).activeEffects).toHaveLength(1);
    const outside = effectStarted({ ...fighting, encounter: null }, "Bladesong");
    const later = { ...outside, encounter: { round: 500, initiative: null } };
    expect(effectRoundsLeft(later, "Bladesong", 10)).toBeNull();
    expect(roundAdvanced(later, durations).activeEffects).toEqual([{ name: "Bladesong" }]);
  });

  it("ends Vex once the round after the character's next has begun", () => {
    const vexed = effectStarted(fighting, VEX);
    const next = roundAdvanced(vexed, effectDurations("one", []));
    expect(next.activeEffects).toEqual([{ name: VEX, round: 3 }]);
    expect(roundAdvanced(next, effectDurations("one", [])).activeEffects).toEqual([]);
    expect(encounterEnded(vexed).activeEffects).toEqual([]);
  });

  it("forgets the rounds when the encounter ends, so a later encounter starts clean", () => {
    const ended = encounterEnded(effectStarted(fighting, "Bladesong"));
    expect(ended.activeEffects).toEqual([{ name: "Bladesong" }]);
  });
});

describe("a homebrew race trait and its subrace trait of one name", () => {
  const RACE = "trait|homebrew|r|Keen Senses";
  const SUBRACE = "trait|homebrew|r|1|Keen Senses";
  const twin = (usesKey: string, mechanics: Mechanic[]) => ({
    origin: "race" as const,
    ref: { name: "Keen Senses", source: "HB" },
    levels: 1,
    mechanics,
    usesKey,
  });
  const keen = (started: string[] = []): Holder & Pick<HoldsFeatures, "homebrewGranted"> => ({
    ...definition,
    feats: [],
    optionalFeatures: [],
    homebrewGranted: [
      twin(RACE, [
        { kind: "active", rounds: 10 },
        { kind: "speed", bonus: 10, while: "active" },
      ]),
      twin(SUBRACE, [
        { kind: "active", endsOn: ["incapacitated"] },
        { kind: "speed", bonus: 5, while: "inactive" },
      ]),
    ],
    started: new Set(started),
  });
  const walk = (holder: Holder) => speedWithFeats({ walk: 30 }, holder, undefined).speed.walk;
  const [race, subrace] = startableFeatures(keen());
  const fighting = { ...state, activeEffects: [], encounter: { round: 1, initiative: null } };

  it("lists each trait's effect under its own uses key", () => {
    expect([race?.key, subrace?.key]).toEqual([RACE, SUBRACE]);
  });

  it("applies only the started trait's mechanics, either way round", () => {
    expect(walk(keen())).toBe(35);
    expect(walk(keen([RACE]))).toBe(45);
    expect(walk(keen([SUBRACE]))).toBe(30);
    expect(walk(keen([RACE, SUBRACE]))).toBe(40);
  });

  it("starts each apart, and ending one leaves the other running", () => {
    if (!race || !subrace) throw new Error("both traits start an effect");
    const both = effectStarted(effectStarted(fighting, race), subrace);
    expect(both.activeEffects).toEqual([
      { name: "Keen Senses", key: RACE, round: 1 },
      { name: "Keen Senses", key: SUBRACE, round: 1 },
    ]);
    expect(effectStarted(both, race)).toBe(both);
    const ended = effectEnded(both, subrace);
    expect(effectRunning(ended, race)).toBe(true);
    expect(effectRunning(ended, subrace)).toBe(false);
  });

  it("lapses or ends early only the effect whose time or cause it is", () => {
    if (!race || !subrace) throw new Error("both traits start an effect");
    const both = effectStarted(effectStarted(fighting, race), subrace);
    const late = { ...both, encounter: { round: 10, initiative: null } };
    const lapsed = roundAdvanced(late, effectDurations("one", [race, subrace]));
    expect(lapsed.activeEffects).toEqual([{ name: "Keen Senses", key: SUBRACE, round: 1 }]);
    expect(effectsGone(late, lapsed)).toEqual(["Keen Senses"]);
    expect(effectsEndedBy(both, [race, subrace], "incapacitated").activeEffects).toEqual([
      { name: "Keen Senses", key: RACE, round: 1 },
    ]);
  });

  it("reads an effect saved by name alone as both running, and ending either ends it", () => {
    if (!race || !subrace) throw new Error("both traits start an effect");
    const saved = { activeEffects: [{ name: "Keen Senses" }] };
    expect(walk(keen(["Keen Senses"]))).toBe(40);
    expect(effectRunning(saved, race)).toBe(true);
    expect(effectRunning(saved, subrace)).toBe(true);
    expect(effectEnded(saved, subrace).activeEffects).toEqual([]);
  });

  it("keeps a trait's keyed effect running and endable once its twin is gone", () => {
    const [raceOnly] = keen([RACE]).homebrewGranted ?? [];
    if (!raceOnly) throw new Error("the race trait is granted");
    const alone = { ...keen([RACE]), homebrewGranted: [raceOnly] };
    expect(walk(alone)).toBe(40);
    const [left] = startableFeatures(alone);
    if (!left) throw new Error("the race trait starts an effect");
    expect(left.key).toBe(RACE);
    const running = { activeEffects: [{ name: "Keen Senses", key: RACE }] };
    expect(effectRunning(running, left)).toBe(true);
    expect(effectEnded(running, left).activeEffects).toEqual([]);
    expect(startableFeatures({ ...alone, started: new Set() })[0]?.key).toBeUndefined();
  });

  it("leaves a feature with no twin keyed by name alone", () => {
    expect(startableFeatures(bladesinger()).map(({ key }) => key)).toEqual([undefined]);
    expect(effectStarted({ activeEffects: [] }, "Bladesong").activeEffects).toEqual([
      { name: "Bladesong" },
    ]);
  });
});
