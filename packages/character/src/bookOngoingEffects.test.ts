import { describe, expect, it } from "vitest";
import { armorClassEffects } from "./armorClassEffects.ts";
import type { CharacterCatalog } from "./catalog.ts";
import type { CharacterDefinition } from "./definition.ts";
import { speedWithFeats } from "./featEffects.ts";
import { featGrants } from "./featGrants.ts";
import { featureRolls } from "./featureRolls.ts";
import { sizeWithFeatures } from "./featureSize.ts";
import { SUBCLASS_NAMES, startableFeatures } from "./heldFeatures.ts";
import { restedState } from "./rest.ts";
import { defaultCharacterState } from "./state.ts";
import { definition } from "./test/vex.ts";

type Holder = CharacterDefinition & { started?: ReadonlySet<string> };

const subclassOf = (short: string, source: string) => {
  const [name, subclassSource] = (SUBCLASS_NAMES.get(`${short}|${source}`) ?? "").split("|");
  if (!name || !subclassSource) throw new Error(`no subclass ${short}`);
  return { name, source: subclassSource };
};

const levelled = (
  className: string,
  count: number,
  subclass: [string, string],
  extra: Partial<Holder> = {},
): Holder => ({
  ...definition,
  feats: [],
  optionalFeatures: [],
  levels: Array.from({ length: count }, (_, index) => ({
    class: { name: className, source: className === "Artificer" ? "TCE" : "PHB" },
    ...(index === 0 && { subclass: subclassOf(...subclass) }),
  })),
  ...extra,
});

const invoked = (name: string, extra: Partial<Holder> = {}): Holder =>
  levelled("Fighter", 3, ["Rune Knight", "TCE"], {
    optionalFeatures: [{ featureType: "RN", ref: { name, source: "TCE" } }],
    ...extra,
  } as Partial<Holder>);

const startable = (holder: Holder, name: string) =>
  startableFeatures(holder).find((feature) => feature.name === name);

const OPTIONAL = { houseRules: { optionalClassFeatures: true } } as Partial<Holder>;
const INCAPACITATED = ["incapacitated"];

describe("PHB, XGE and TCE features outside the SRD that start and end from their card", () => {
  it.each<[string, Holder, number | undefined, string[]]>([
    ["Corona of Light", levelled("Cleric", 17, ["Light", "PHB"]), 10, []],
    [
      "Channel Divinity: Knowledge of the Ages",
      levelled("Cleric", 2, ["Knowledge", "PHB"]),
      100,
      [],
    ],
    ["Channel Divinity: Cloak of Shadows", levelled("Cleric", 6, ["Trickery", "PHB"]), 2, []],
    ["Channel Divinity: Invoke Duplicity", levelled("Cleric", 2, ["Trickery", "PHB"]), 10, []],
    ["Elder Champion", levelled("Paladin", 20, ["Ancients", "PHB"]), 10, []],
    ["Cloak of Shadows", levelled("Monk", 11, ["Shadow", "PHB"]), undefined, []],
    ["The Third Eye", levelled("Wizard", 10, ["Divination", "PHB"]), undefined, INCAPACITATED],
    ["Mantle of Majesty", levelled("Bard", 6, ["Glamour", "XGE"]), 10, INCAPACITATED],
    ["Unbreakable Majesty", levelled("Bard", 14, ["Glamour", "XGE"]), 10, INCAPACITATED],
    ["Mantle of Whispers", levelled("Bard", 6, ["Whispers", "XGE"]), 600, []],
    ["Spirit Totem", levelled("Druid", 2, ["Shepherd", "XGE"]), 10, INCAPACITATED],
    ["Slayer's Prey", levelled("Ranger", 3, ["Monster Slayer", "XGE"]), undefined, []],
    ["Ethereal Step", levelled("Ranger", 7, ["Horizon Walker", "XGE"]), 1, []],
    ["Hexblade's Curse", levelled("Warlock", 1, ["Hexblade", "XGE"]), 10, INCAPACITATED],
    ["Fighting Spirit", levelled("Fighter", 3, ["Samurai", "XGE"]), 1, []],
    ["Kensei's Shot", levelled("Monk", 3, ["Kensei", "XGE"]), 1, []],
    ["Insightful Fighting", levelled("Rogue", 3, ["Inquisitive", "XGE"]), 10, []],
    ["Wind Soul", levelled("Sorcerer", 18, ["Storm", "XGE"]), 600, []],
    ["Experimental Elixir", levelled("Artificer", 3, ["Alchemist", "TCE"]), undefined, []],
    ["Starry Form", levelled("Druid", 2, ["Stars", "TCE"]), 100, INCAPACITATED],
    ["Symbiotic Entity", levelled("Druid", 2, ["Spores", "TCE"]), 100, []],
    ["Arms of the Astral Self", levelled("Monk", 3, ["Astral Self", "TCE"]), 100, INCAPACITATED],
    ["Visage of the Astral Self", levelled("Monk", 6, ["Astral Self", "TCE"]), 100, INCAPACITATED],
    ["Awakened Astral Self", levelled("Monk", 17, ["Astral Self", "TCE"]), 100, INCAPACITATED],
    ["Giant's Might", levelled("Fighter", 3, ["Rune Knight", "TCE"]), 10, []],
    ["Psi-Powered Leap", levelled("Fighter", 7, ["Psi Warrior", "TCE"]), 1, []],
    ["Bulwark of Force", levelled("Fighter", 15, ["Psi Warrior", "TCE"]), 10, INCAPACITATED],
    ["Mortal Bulwark", levelled("Paladin", 20, ["Watchers", "TCE"]), 10, []],
    ["Steps of Night", levelled("Cleric", 6, ["Twilight", "TCE"]), 10, []],
    [
      "Channel Divinity: Twilight Sanctuary",
      levelled("Cleric", 2, ["Twilight", "TCE"]),
      10,
      INCAPACITATED,
    ],
    ["Emboldening Bond", levelled("Cleric", 1, ["Peace", "TCE"]), 100, []],
    ["Writhing Tide", levelled("Ranger", 7, ["Swarmkeeper", "TCE"]), 10, INCAPACITATED],
    ["Ghost Walk", levelled("Rogue", 13, ["Phantom", "TCE"]), 100, []],
    ["Psychic Veil", levelled("Rogue", 13, ["Soulknife", "TCE"]), 600, []],
    ["Trance of Order", levelled("Sorcerer", 14, ["Clockwork Soul", "TCE"]), 10, []],
    ["Revelation in Flesh", levelled("Sorcerer", 14, ["Aberrant Mind", "TCE"]), 100, []],
    ["Elemental Gift", levelled("Warlock", 6, ["Genie", "TCE"]), 100, []],
    ["Favored Foe", { ...levelled("Ranger", 1, ["Hunter", "PHB"]), ...OPTIONAL }, 10, []],
    ["Nature's Veil", { ...levelled("Ranger", 10, ["Hunter", "PHB"]), ...OPTIONAL }, 1, []],
    ["Fade Away", { ...definition, feats: [{ ref: { name: "Fade Away", source: "XGE" } }] }, 2, []],
    ["Frost Rune", invoked("Frost Rune"), 100, []],
    ["Hill Rune", invoked("Hill Rune"), 10, []],
    ["Storm Rune", invoked("Storm Rune"), 10, INCAPACITATED],
    ["Peerless Athlete", levelled("Paladin", 3, ["Glory", "TCE"]), 100, []],
    ["Living Legend", levelled("Paladin", 20, ["Glory", "TCE"]), 10, []],
    ["Watcher's Will", levelled("Paladin", 3, ["Watchers", "TCE"]), 10, []],
    ["Emissary of Peace", levelled("Paladin", 3, ["Redemption", "XGE"]), 100, []],
    ["Avenging Angel", levelled("Paladin", 20, ["Vengeance", "PHB"]), 600, []],
    ["Agile Parry", levelled("Monk", 3, ["Kensei", "XGE"]), 1, []],
    ["Umbral Form", levelled("Sorcerer", 18, ["Shadow", "XGE"]), 10, INCAPACITATED],
  ])(
    "lists %s as startable for the rounds the rules text gives",
    (name, holder, rounds, endsOn) => {
      expect(startable(holder, name)).toEqual(
        expect.objectContaining({ name, endsOn, ...(rounds !== undefined && { rounds }) }),
      );
      expect(startable(holder, name)?.rounds).toBe(rounds);
    },
  );
});

describe("what a started feature gives while it runs", () => {
  const modifiers = () => 0;
  const asRunning = (holder: Holder, ...names: string[]): Holder => ({
    ...holder,
    started: new Set(names),
  });

  it("gives Giant's Might advantage on Strength checks and saves only while it runs", () => {
    const knight = levelled("Fighter", 3, ["Rune Knight", "TCE"]);
    expect(featureRolls(knight, modifiers, false).effects).toEqual([]);
    expect(featureRolls(asRunning(knight, "Giant's Might"), modifiers, false).effects).toEqual([
      expect.objectContaining({ source: "Giant's Might", roll: "check", target: "str" }),
      expect.objectContaining({ source: "Giant's Might", roll: "save", target: "str" }),
    ]);
  });

  it("gives the Visage of the Astral Self advantage on Insight and Intimidation only while it runs", () => {
    const monk = levelled("Monk", 6, ["Astral Self", "TCE"]);
    expect(featureRolls(monk, modifiers, false).effects).toEqual([]);
    expect(
      featureRolls(asRunning(monk, "Visage of the Astral Self"), modifiers, false).effects.map(
        ({ target }) => target,
      ),
    ).toEqual(["insight", "intimidation"]);
  });

  it("adds the Frost Rune's +2 to Strength and Constitution saves only while it runs", () => {
    const frost = invoked("Frost Rune");
    expect(featureRolls(frost, modifiers, false).bonuses).toEqual([]);
    expect(
      featureRolls(asRunning(frost, "Frost Rune"), modifiers, false).bonuses.map(
        ({ target, term }) => [target, term.value],
      ),
    ).toEqual([
      ["str", 2],
      ["con", 2],
    ]);
  });

  it("adds the Awakened Astral Self's +2 to Armor Class only while it runs", () => {
    const stance = {
      armor: "none" as const,
      shield: false,
      meleeWeapons: 0,
      dexterityScore: 14,
      modifierOf: modifiers,
    };
    const monk = levelled("Monk", 17, ["Astral Self", "TCE"]);
    expect(armorClassEffects(monk, stance).bonus).toEqual([]);
    expect(armorClassEffects(asRunning(monk, "Awakened Astral Self"), stance).bonus).toEqual([
      expect.objectContaining({ value: 2 }),
    ]);
  });

  it("gives a flying speed only while Ghost Walk, Writhing Tide, Elemental Gift or Steps of Night runs", () => {
    const fly = (holder: Holder) => speedWithFeats({ walk: 30 }, holder, undefined).speed.fly;
    for (const [holder, name, speed] of [
      [levelled("Rogue", 13, ["Phantom", "TCE"]), "Ghost Walk", 10],
      [levelled("Ranger", 7, ["Swarmkeeper", "TCE"]), "Writhing Tide", 10],
      [levelled("Warlock", 6, ["Genie", "TCE"]), "Elemental Gift", 30],
      [levelled("Cleric", 6, ["Twilight", "TCE"]), "Steps of Night", 30],
    ] as const) {
      expect(fly(holder)).toBeUndefined();
      expect(fly(asRunning(holder, name))).toBe(speed);
    }
  });
});

describe("what else a started feature gives while it runs", () => {
  const catalog = {
    featGrants: new Map(),
    itemSkills: new Map(),
    skills: [],
    raceDefenses: { resistChoice: [] },
  } as unknown as CharacterCatalog;
  const asRunning = (holder: Holder, name: string): Holder => ({
    ...holder,
    started: new Set([name]),
  });

  it("gives Mortal Bulwark truesight out to 120 feet only while it runs", () => {
    const truesight = (holder: Holder) =>
      featGrants(holder, catalog).senses.find(({ from }) => from === "Mortal Bulwark");
    const watcher = levelled("Paladin", 20, ["Watchers", "TCE"]);
    expect(truesight(watcher)).toBeUndefined();
    expect(truesight(asRunning(watcher, "Mortal Bulwark"))).toEqual({
      name: "truesight",
      range: 120,
      from: "Mortal Bulwark",
    });
  });

  it("makes a character smaller than Large into a Large one only while Giant's Might runs", () => {
    const knight = levelled("Fighter", 3, ["Rune Knight", "TCE"]);
    const running = asRunning(knight, "Giant's Might");
    expect(sizeWithFeatures("medium", knight).size).toBe("medium");
    expect(sizeWithFeatures("medium", running).size).toBe("large");
    expect(sizeWithFeatures("small", running).size).toBe("large");
    expect(sizeWithFeatures("huge", running).size).toBe("huge");
  });

  it("lowers Wind Soul's flying speed from 60 to 30 feet while it runs", () => {
    const fly = (holder: Holder) => speedWithFeats({ walk: 30 }, holder, undefined).speed.fly;
    const storm = levelled("Sorcerer", 18, ["Storm", "XGE"]);
    expect(fly(storm)).toBe(60);
    expect(fly(asRunning(storm, "Wind Soul"))).toBe(30);
  });

  it.each([
    ["dao", "bludgeoning", "PHB", 1],
    ["djinni", "thunder", "PHB", 1],
    ["efreeti", "fire", "PHB", 1],
    ["marid", "cold", "PHB", 1],
    ["marid", "cold", "XPHB", 3],
  ] as const)(
    "gives a %s's Elemental Gift resistance to %s damage under the %s warlock, the kind picked at level %i",
    (kind, damage, classSource, level) => {
      const feature = {
        name: "The Genie",
        source: "TCE",
        className: "Warlock",
        classSource,
        subclass: { shortName: "Genie", source: "TCE" },
        level,
      };
      const resisted = (holder: Holder) =>
        featGrants(holder, catalog)
          .defenses.filter(({ from }) => from === "Elemental Gift")
          .flatMap(({ resist }) => resist);
      const phb = levelled("Warlock", 6, ["Genie", "TCE"]);
      const genie = {
        ...phb,
        levels: phb.levels.map((entry) => ({
          ...entry,
          class: { name: "Warlock", source: classSource },
        })),
      };
      expect(resisted(genie)).toEqual([]);
      expect(
        resisted({
          ...genie,
          featureChoices: [{ feature, options: [], picks: { option: [kind] } }],
        }),
      ).toEqual([damage]);
    },
  );
});

describe("a rest ends a started feature that lasts until one", () => {
  const sheet = {
    hitDice: [],
    spellSlots: [],
    pactSlots: null,
    classResources: [],
    hitPointMaximum: { computed: 30, manual: null, terms: [] },
    hitPointMaximumKeptBy: null,
  };

  it.each([
    ["Slayer's Prey", levelled("Ranger", 3, ["Monster Slayer", "XGE"])],
    ["The Third Eye", levelled("Wizard", 10, ["Divination", "PHB"])],
  ] as const)("ends %s on a short or long rest", (name, holder) => {
    const running = { ...defaultCharacterState(), activeEffects: [{ name }] };
    const derived = {
      ...sheet,
      startableFeatures: startableFeatures(holder).map((each) => ({ ...each, blockedBy: null })),
    };
    for (const length of ["short", "long"] as const)
      expect(restedState(holder, derived, running, length).activeEffects).toEqual([]);
  });
});
