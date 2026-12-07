import { describe, expect, it } from "vitest";
import type { CharacterCatalog } from "./catalog.ts";
import type { CharacterDefinition } from "./definition.ts";
import { featGrants } from "./featGrants.ts";
import { FEATURE_MECHANICS } from "./featureMechanicRecords.ts";
import { featurePickOffers } from "./heldFeatures.ts";
import { entryKey } from "./keys.ts";
import { definition } from "./test/vex.ts";

const SKILLS = [
  "acrobatics",
  "animal handling",
  "athletics",
  "insight",
  "medicine",
  "perception",
  "stealth",
].map((name) => ({ ref: { name, source: "XPHB" } }));

const catalog = {
  featGrants: new Map(),
  itemSkills: new Map(),
  skills: SKILLS,
  raceDefenses: { resistChoice: [] },
} as unknown as CharacterCatalog;

const classOf = (
  className: string,
  count: number,
  subclass?: string,
  extra: Partial<CharacterDefinition> = {},
): CharacterDefinition => ({
  ...definition,
  edition: "one",
  feats: [],
  optionalFeatures: [],
  levels: Array.from({ length: count }, (_, index) => ({
    class: { name: className, source: "XPHB" },
    ...(index === 0 && subclass ? { subclass: { name: subclass, source: "XPHB" } } : {}),
  })),
  ...extra,
});

const granted = (character: CharacterDefinition) => featGrants(character, catalog).granted;
const names = (list: { name: string }[]) => list.map(({ name }) => name);

describe("the 2024 Player's Handbook proficiency features", () => {
  it("gives a 2024 Cleric martial weapons and heavy armor at level 1, where a Warden takes medium armor", () => {
    expect(names(granted(classOf("Cleric", 1)).weapons)).toEqual(["martial"]);
    expect(names(granted(classOf("Cleric", 1)).armor)).toEqual(["heavy"]);
    expect(names(granted(classOf("Druid", 1)).armor)).toEqual(["medium"]);
  });

  it("gives a Rogue Wisdom and Charisma saves from level 15 only", () => {
    expect(names(granted(classOf("Rogue", 15)).savingThrows)).toEqual(["wis", "cha"]);
    expect(granted(classOf("Rogue", 14)).savingThrows).toEqual([]);
  });

  it("gives a Warrior of Mercy two skills and the Herbalism Kit, and an Assassin its two kits", () => {
    const mercy = granted(classOf("Monk", 3, "Warrior of Mercy"));
    expect(names(mercy.tools)).toEqual(["herbalism kit"]);
    expect(mercy.skills.map(({ ref }) => ref.name)).toEqual(["insight", "medicine"]);
    expect(names(granted(classOf("Rogue", 3, "Assassin")).tools)).toEqual([
      "disguise kit",
      "poisoner's kit",
    ]);
  });

  it("gives a College of Valor Bard medium armor, shields and martial weapons", () => {
    const valor = granted(classOf("Bard", 3, "College of Valor"));
    expect(names(valor.armor)).toEqual(["medium", "shield"]);
    expect(names(valor.weapons)).toEqual(["martial"]);
  });

  it("gives a Gloom Stalker Wisdom saves from level 7", () => {
    expect(names(granted(classOf("Ranger", 7, "Gloom Stalker")).savingThrows)).toEqual(["wis"]);
    expect(granted(classOf("Ranger", 6, "Gloom Stalker")).savingThrows).toEqual([]);
  });

  describe("Iron Mind", () => {
    const stalker = (extra: Partial<CharacterDefinition> = {}) =>
      classOf("Ranger", 7, "Gloom Stalker", extra);
    const key = {
      className: "Ranger",
      classSource: "XPHB",
      subclass: { shortName: "Gloom Stalker", source: "XPHB" },
      name: "Iron Mind",
      source: "XPHB",
      level: 7,
    };
    const picking = (pick: "int" | "cha" | "wis"): Partial<CharacterDefinition> => ({
      featureChoices: [{ feature: key, options: [], picks: { savingThrows: [pick] } }],
    });
    const proficient = (
      extra: Partial<CharacterDefinition> = {},
    ): Partial<CharacterDefinition> => ({
      ...extra,
      proficiencies: { ...definition.proficiencies, savingThrows: ["wis"] },
    });

    it("offers a pick of Intelligence or Charisma only to one already proficient in Wisdom saves", () => {
      const offers = (held: readonly ("wis" | "str")[]) =>
        featurePickOffers(key, undefined, held).map(({ from }) => from);
      expect(offers(["wis"])).toEqual([["int", "cha"]]);
      expect(offers(["str"])).toEqual([]);
    });

    it("grants Wisdom with no pick to one not proficient, and ignores a stored pick", () => {
      const held = stalker({
        ...picking("cha"),
        proficiencies: { ...definition.proficiencies, savingThrows: [] },
      });
      expect(names(granted(held).savingThrows)).toEqual(["wis"]);
    });

    it("grants the picked saving throw to one already proficient in Wisdom saves", () => {
      expect(names(granted(stalker(proficient(picking("cha")))).savingThrows)).toEqual([
        "wis",
        "cha",
      ]);
      expect(names(granted(stalker(proficient())).savingThrows)).toEqual(["wis"]);
    });

    it("takes Wisdom saves from a feat, and from another feature, to unlock the pick", () => {
      const WARY = { name: "Wary", source: "XPHB" };
      const wary = {
        savingThrows: ["wis"],
        skills: [],
        expertise: [],
        tools: [],
        languages: [],
        armor: [],
        weapons: [],
        resist: [],
        immune: [],
        conditionImmune: [],
        senses: [],
        offers: [],
      };
      const withFeat = {
        ...catalog,
        featGrants: new Map([[entryKey(WARY), { name: WARY.name, ...wary }]]),
      } as unknown as CharacterCatalog;
      const none = { proficiencies: { ...definition.proficiencies, savingThrows: [] } };
      const feat = stalker({ ...picking("cha"), ...none, feats: [{ ref: WARY }] });
      expect(names(featGrants(feat, withFeat).granted.savingThrows)).toEqual(["wis", "cha"]);

      const rogue = {
        ...stalker({ ...picking("cha"), ...none }),
        levels: [...classOf("Rogue", 15).levels, ...classOf("Ranger", 7, "Gloom Stalker").levels],
      };
      expect(names(granted(rogue).savingThrows)).toContain("cha");
    });

    it("does not let Iron Mind's own Wisdom grant unlock its pick", () => {
      const held = stalker({
        ...picking("cha"),
        proficiencies: { ...definition.proficiencies, savingThrows: [] },
      });
      expect(names(granted(held).savingThrows)).not.toContain("cha");
    });

    it("refuses a pick of an ability outside the set", () => {
      expect(names(granted(stalker(proficient(picking("wis")))).savingThrows)).toEqual(["wis"]);
    });
  });

  it.each([
    ["Bard", 2, "Expertise", { fields: ["expertise"], count: 2 }],
    ["Rogue", 1, "Expertise", { fields: ["expertise"], count: 2 }],
    ["Ranger", 2, "Deft Explorer", { fields: ["languages"], count: 2 }],
    ["Rogue", 1, "Thieves' Cant", { fields: ["languages"], count: 1 }],
  ] as const)("offers a 2024 %s level %i %s its picks", (className, level, name, offer) => {
    const feature = { name, source: "XPHB", className, classSource: "XPHB", level };
    expect(featurePickOffers(feature)).toContainEqual(expect.objectContaining(offer));
  });

  it("offers a Battle Master one artisan's tool and one Fighter skill, and a Barbarian one skill from its own list", () => {
    const studentOfWar = {
      name: "Student of War",
      source: "XPHB",
      className: "Fighter",
      classSource: "XPHB",
      subclass: { shortName: "Battle Master", source: "XPHB" },
      level: 3,
    };
    expect(featurePickOffers(studentOfWar)).toEqual([
      { fields: ["tools"], count: 1, from: null, types: ["artisan"] },
      expect.objectContaining({ fields: ["skills"], count: 1 }),
    ]);
    const primalKnowledge = {
      name: "Primal Knowledge",
      source: "XPHB",
      className: "Barbarian",
      classSource: "XPHB",
      level: 3,
    };
    const [offer] = featurePickOffers(primalKnowledge);
    expect(offer?.from).toContain("athletics");
    expect(offer?.from).not.toContain("acrobatics");
  });

  it("applies a Battle Master's picked skill and artisan's tool", () => {
    const feature = {
      name: "Student of War",
      source: "XPHB",
      className: "Fighter",
      classSource: "XPHB",
      subclass: { shortName: "Battle Master", source: "XPHB" },
      level: 3,
    };
    const master = classOf("Fighter", 3, "Battle Master", {
      featureChoices: [
        {
          feature,
          options: [],
          picks: { skills: ["athletics"], tools: ["smith's tools"] },
        },
      ],
    });
    const { skills, tools } = granted(master);
    expect(skills.map(({ ref }) => ref.name)).toEqual(["athletics"]);
    expect(names(tools)).toEqual(["smith's tools"]);
  });

  it("applies a Lore Bard's three picked skills", () => {
    const feature = {
      name: "Bonus Proficiencies",
      source: "XPHB",
      className: "Bard",
      classSource: "XPHB",
      subclass: { shortName: "Lore", source: "XPHB" },
      level: 3,
    };
    const lore = classOf("Bard", 3, "College of Lore", {
      featureChoices: [
        { feature, options: [], picks: { skills: ["athletics", "insight", "stealth"] } },
      ],
    });
    expect(
      granted(lore)
        .skills.map(({ ref }) => ref.name)
        .sort(),
    ).toEqual(["athletics", "insight", "stealth"]);
  });

  it("marks the 2024 feats and the elf and human traits narrative where their rows grant", () => {
    const narrative = (name: string) =>
      FEATURE_MECHANICS.find(({ ref }) => ref.name === name && ref.source === "XPHB")?.narrative;
    const marked = [
      "Boon of Skill",
      "Chef",
      "Crafter",
      "Heavily Armored",
      "Keen Mind",
      "Keen Senses",
      "Lightly Armored",
      "Martial Weapon Training",
      "Moderately Armored",
      "Musician",
      "Observant",
      "Pact of the Blade",
      "Poisoner",
      "Resilient",
      "Skill Expert",
      "Skilled",
      "Skillful",
      "Tavern Brawler",
      "Weapon Master",
    ];
    for (const name of marked) expect(narrative(name), name).toBe(true);
  });
});
