import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  appliedBackgroundFieldsSchema,
  appliedFeatFieldsSchema,
  type CharacterFeatures,
} from "@dnd/catalog";
import { type CharacterDefinition, characterDefinitionSchema } from "@dnd/character";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { z } from "zod";
import { insertCharacter } from "../db/queries/characters.ts";
import { publishFeaturesFixture } from "../db/queries/contentFixture.ts";
import { backgroundEntryGroup, rowFeature } from "../db/queries/features.ts";
import {
  insertHomebrewBackground,
  insertHomebrewClass,
  insertHomebrewFeat,
  insertHomebrewOptionalFeature,
  insertHomebrewRace,
  insertHomebrewSubclass,
  insertHomebrewSubrace,
  replaceHomebrewClassFeatures,
  replaceHomebrewSubclassFeatures,
} from "../db/queries/homebrew.ts";
import { insertHomebrewFeatureEffect } from "../db/queries/homebrew-feature-effects.ts";
import { openTestDatabases } from "../db/testDatabases.ts";
import { featuresRoutes } from "./features.ts";

const FIGHTER = { name: "Fighter", source: "PHB" };
const BARBARIAN = { name: "Barbarian", source: "PHB" };
const BARD = { name: "Bard", source: "PHB" };
const CHAMPION = { name: "Champion", source: "PHB" };
const TOTEM_WARRIOR = { name: "Path of the Totem Warrior", source: "PHB" };
const STORM_HERALD = { name: "Path of the Storm Herald", source: "XGE" };
const ELF = { name: "Elf", source: "PHB" };
const ACOLYTE = { name: "Acolyte", source: "PHB" };
const ALERT = { name: "Alert", source: "PHB" };
const ARCHERY = { name: "Archery", source: "PHB" };
const MAGE_SLAYER = { name: "Mage Slayer", source: "PHB" };
const MISTY_VISIONS = { name: "Misty Visions", source: "PHB" };

const json = (ref: { name: string; source: string }, extra: object = {}) =>
  JSON.stringify({ ...ref, entries: [`${ref.name} text.`], ...extra });

const classFeature = (name: string, klass: { name: string; source: string }, level: number) => ({
  name,
  source: "PHB",
  class_name: klass.name,
  class_source: klass.source,
  level,
  edition: "classic",
  json: json({ name, source: "PHB" }),
});

const totem = (name: string, source: string) => ({
  name,
  source,
  class_name: "Barbarian",
  class_source: "PHB",
  subclass_short_name: "Totem Warrior",
  subclass_source: "PHB",
  level: 3,
  edition: "classic",
  json: json({ name, source }),
});

const storm = (name: string, level: number) => ({
  ...totem(name, "XGE"),
  subclass_short_name: "Storm Herald",
  subclass_source: "XGE",
  level,
});

const environments = (offering: string, level: number) =>
  ["Desert", "Sea"].map((name) => ({
    ...storm(name, level),
    offered_by_name: offering,
    offered_by_source: "XGE",
  }));

const definitionWith = (
  overrides: Partial<z.input<typeof characterDefinitionSchema>> = {},
): CharacterDefinition =>
  characterDefinitionSchema.parse({
    name: "Vex",
    edition: "classic",
    levels: [
      { class: FIGHTER },
      { class: FIGHTER },
      { class: FIGHTER, subclass: CHAMPION },
      { class: FIGHTER },
    ],
    race: ELF,
    subrace: { name: "High", source: "PHB" },
    background: ACOLYTE,
    abilityScores: { str: 16, dex: 14, con: 14, int: 12, wis: 10, cha: 8 },
    proficiencies: {
      savingThrows: [],
      skills: [],
      armor: [],
      weapons: [],
      tools: [],
      languages: [],
    },
    inventory: [],
    spells: [],
    feats: [{ ref: ALERT, level: 4 }],
    optionalFeatures: [
      { ref: ARCHERY, featureType: "FS:F", grantedBy: { kind: "class", ref: FIGHTER } },
    ],
    ...overrides,
  });

describe("featuresRoutes", () => {
  let dataDir: string;
  let opened: ReturnType<typeof openTestDatabases>;
  let routes: ReturnType<typeof featuresRoutes>;

  const store = (definition: CharacterDefinition) =>
    insertCharacter(opened.charactersDb, { id: "1", definition });

  const features = async (): Promise<CharacterFeatures> => {
    const res = await routes.request("/characters/1/features");
    expect(res.status).toBe(200);
    return res.json();
  };

  beforeAll(() => {
    dataDir = mkdtempSync(join(tmpdir(), "features-routes-"));
    publishFeaturesFixture(dataDir, {
      classes: [
        { ...FIGHTER, edition: "classic", hit_die: 10, json: json(FIGHTER) },
        { ...BARBARIAN, edition: "classic", hit_die: 12, json: json(BARBARIAN) },
        { ...BARD, edition: "classic", hit_die: 8, json: json(BARD) },
      ],
      subclasses: [
        {
          ...TOTEM_WARRIOR,
          short_name: "Totem Warrior",
          class_name: "Barbarian",
          class_source: "PHB",
          edition: "classic",
          json: json(TOTEM_WARRIOR),
        },
        {
          ...STORM_HERALD,
          short_name: "Storm Herald",
          class_name: "Barbarian",
          class_source: "PHB",
          edition: "classic",
          json: json(STORM_HERALD),
        },
        {
          ...CHAMPION,
          short_name: "Champion",
          class_name: "Fighter",
          class_source: "PHB",
          edition: "classic",
          json: json(CHAMPION),
        },
      ],
      classFeatures: [
        { ...classFeature("Second Wind", FIGHTER, 1), uses: 1, uses_reset: "short" },
        classFeature("Ability Score Improvement", FIGHTER, 4),
        classFeature("Extra Attack", FIGHTER, 5),
        classFeature("Ability Score Improvement", BARBARIAN, 4),
        classFeature("Expertise", BARD, 3),
        {
          ...classFeature("Primal Knowledge", BARBARIAN, 3),
          source: "TCE",
          json: json({ name: "Primal Knowledge", source: "TCE" }, { isClassFeatureVariant: true }),
        },
        {
          ...classFeature("Martial Versatility", FIGHTER, 4),
          source: "TCE",
          json: json(
            { name: "Martial Versatility", source: "TCE" },
            { isClassFeatureVariant: true },
          ),
        },
      ],
      subclassFeatures: [
        { ...totem("Totem Spirit", "PHB"), choose: 1 },
        ...[
          ["Bear", "PHB"],
          ["Elk", "SCAG"],
        ].map(([name = "", source = ""]) => ({
          ...totem(name, source),
          offered_by_name: "Totem Spirit",
          offered_by_source: "PHB",
        })),
        { ...totem("Elk Stride", "SCAG"), offered_by_name: "Elk", offered_by_source: "SCAG" },
        { ...storm("Storm Aura", 3), choose: 1 },
        ...environments("Storm Aura", 3),
        { ...storm("Storm Soul", 6), follows_name: "Storm Aura", follows_source: "XGE" },
        ...environments("Storm Soul", 6),
        {
          name: "Improved Critical",
          source: "PHB",
          class_name: "Fighter",
          class_source: "PHB",
          subclass_short_name: "Champion",
          subclass_source: "PHB",
          level: 3,
          edition: "classic",
          json: json({ name: "Improved Critical", source: "PHB" }),
          uses: 3,
          uses_reset: "long",
        },
        {
          name: "Tactical Variant",
          source: "TCE",
          class_name: "Fighter",
          class_source: "PHB",
          subclass_short_name: "Champion",
          subclass_source: "PHB",
          level: 3,
          edition: "classic",
          json: json({ name: "Tactical Variant", source: "TCE" }, { isClassFeatureVariant: true }),
        },
      ],
      races: [
        {
          ...ELF,
          edition: "classic",
          json: JSON.stringify({
            ...ELF,
            entries: [{ type: "entries", name: "Trance", entries: ["You meditate."] }],
          }),
          trait_uses: JSON.stringify({ Trance: { uses: 1, reset: "long" } }),
        },
      ],
      subraces: [
        {
          name: "High",
          source: "PHB",
          race_name: "Elf",
          race_source: "PHB",
          edition: "classic",
          json: JSON.stringify({
            name: "High",
            source: "PHB",
            entries: [
              "Unnamed prose is no trait.",
              { type: "entries", name: "Darkvision", entries: ["You see in the dark."] },
              { type: "entries", name: "Cantrip", entries: ["You know one cantrip."] },
            ],
          }),
          trait_uses: JSON.stringify({ Cantrip: { uses: 1, reset: "long" } }),
        },
      ],
      backgrounds: [
        {
          ...ACOLYTE,
          edition: "classic",
          json: JSON.stringify({
            ...ACOLYTE,
            entries: [
              { type: "list", items: [] },
              {
                type: "entries",
                name: "Feature: Shelter of the Faithful",
                entries: ["Temples take you in."],
                data: { isFeature: true },
              },
              { type: "entries", name: "Suggested Characteristics", entries: [] },
            ],
          }),
        },
        {
          name: "Sage",
          source: "XPHB",
          edition: "one",
          json: json({ name: "Sage", source: "XPHB" }),
        },
      ],
      feats: [
        { ...ALERT, edition: "classic", json: json(ALERT) },
        {
          ...MAGE_SLAYER,
          edition: "classic",
          json: json(MAGE_SLAYER),
          uses: 3,
          uses_reset: "long",
        },
      ],
      optionalFeatures: [
        { ...ARCHERY, edition: "classic", json: json(ARCHERY) },
        {
          ...MISTY_VISIONS,
          edition: "classic",
          json: json(MISTY_VISIONS),
          uses: 1,
          uses_reset: "short",
        },
      ],
    });
  });

  afterAll(() => {
    rmSync(dataDir, { recursive: true, force: true });
  });

  beforeEach(() => {
    opened = openTestDatabases();
    routes = featuresRoutes(opened.charactersDb, dataDir, opened.homebrewDb);
  });

  afterEach(() => {
    opened.charactersDb.$client.close();
    opened.homebrewDb.$client.close();
  });

  it("404s an id that names no character", async () => {
    const res = await routes.request("/characters/nobody/features");
    expect(res.status).toBe(404);
  });

  it("groups every feature by what granted it, in sheet order", async () => {
    store(definitionWith());
    const { groups } = await features();

    expect(groups.map(({ origin, name }) => [origin, name])).toEqual([
      ["class", "Fighter"],
      ["subclass", "Champion"],
      ["race", "Elf (High)"],
      ["background", "Acolyte"],
      ["feat", undefined],
      ["optionalFeature", undefined],
    ]);
    expect(groups[2]?.features.map((feature) => feature.name)).toEqual(["Darkvision", "Cantrip"]);
    expect(groups[3]?.features).toEqual([
      {
        resolved: true,
        name: "Shelter of the Faithful",
        source: "PHB",
        entries: ["Temples take you in."],
      },
    ]);
    expect(groups[4]?.features).toEqual([
      { resolved: true, name: "Alert", source: "PHB", level: 4, entries: ["Alert text."] },
    ]);
    expect(groups[5]?.features).toEqual([
      {
        resolved: true,
        name: "Archery",
        source: "PHB",
        featureType: "FS:F",
        entries: ["Archery text."],
      },
    ]);
  });

  it("carries each limited use the build read, keyed for the state, and none where it read none", async () => {
    store(
      definitionWith({
        feats: [{ ref: ALERT, level: 4 }, { ref: MAGE_SLAYER }],
        optionalFeatures: [
          { ref: ARCHERY, featureType: "FS:F", grantedBy: { kind: "class", ref: FIGHTER } },
          { ref: MISTY_VISIONS, featureType: "EI", grantedBy: { kind: "class", ref: FIGHTER } },
        ],
      }),
    );
    const uses = (await features()).groups.flatMap((group) =>
      group.features.map((feature) => [feature.name, feature.resolved ? feature.uses : undefined]),
    );

    expect(uses).toEqual([
      ["Second Wind", { key: "feature|Fighter|PHB|||1|PHB|Second Wind", count: 1, reset: "short" }],
      ["Ability Score Improvement", undefined],
      [
        "Improved Critical",
        {
          key: "feature|Fighter|PHB|Champion|PHB|3|PHB|Improved Critical",
          count: 3,
          reset: "long",
        },
      ],
      ["Darkvision", undefined],
      ["Cantrip", { key: "trait|catalog|Elf|PHB|Cantrip", count: 1, reset: "long" }],
      ["Shelter of the Faithful", undefined],
      ["Alert", undefined],
      ["Mage Slayer", { key: "feat|PHB|Mage Slayer", count: 3, reset: "long" }],
      ["Archery", undefined],
      ["Misty Visions", { key: "optionalFeature|PHB|Misty Visions", count: 1, reset: "short" }],
    ]);
  });

  it("reads a trait's limited uses off the race row where no subrace is chosen", async () => {
    store(definitionWith({ subrace: undefined }));
    const race = (await features()).groups.find((group) => group.origin === "race");

    expect(
      race?.features.map((feature) => [feature.name, feature.resolved && feature.uses]),
    ).toEqual([["Trance", { key: "trait|catalog|Elf|PHB|Trance", count: 1, reset: "long" }]]);
  });

  it("reads a class's features by its own key and level, never another class's", async () => {
    store(definitionWith());
    const [fighter, champion] = (await features()).groups;

    expect(fighter?.features.map(({ name, level }) => [name, level])).toEqual([
      ["Second Wind", 1],
      ["Ability Score Improvement", 4],
    ]);
    expect(fighter?.features[1]).toMatchObject({ entries: ["Ability Score Improvement text."] });
    expect(champion?.features.map(({ name, level }) => [name, level])).toEqual([
      ["Improved Critical", 3],
    ]);
  });

  it("carries the picks a class feature asks the player for, keyed by the feature", async () => {
    store(definitionWith({ levels: [{ class: BARD }, { class: BARD }, { class: BARD }] }));
    const [bard] = (await features()).groups;
    const expertise = bard?.features.find(({ name }) => name === "Expertise");

    expect(expertise).toMatchObject({
      picks: {
        feature: {
          name: "Expertise",
          source: "PHB",
          className: "Bard",
          classSource: "PHB",
          level: 3,
        },
        offers: [{ fields: ["expertise"], count: 2, from: null }],
      },
    });
  });

  it("carries the picks a homebrew effect on a class feature rules in place of the recorded", async () => {
    insertHomebrewFeatureEffect(opened.homebrewDb, "ruling", {
      name: "Expertise",
      source: "PHB",
      mechanics: [{ kind: "pick", fields: ["expertise"], count: 4 }],
    });
    store(definitionWith({ levels: [{ class: BARD }, { class: BARD }, { class: BARD }] }));
    const [bard] = (await features()).groups;
    const expertise = bard?.features.find(({ name }) => name === "Expertise");

    expect(expertise).toMatchObject({
      picks: { offers: [{ fields: ["expertise"], count: 4, from: null }] },
    });
  });

  it("sizes a class feature's growing pick by the character's level in the class", async () => {
    const primalAt = async (level: number) => {
      store(
        definitionWith({
          levels: Array.from({ length: level }, () => ({ class: BARBARIAN })),
          houseRules: { optionalClassFeatures: true },
        }),
      );
      const [barbarian] = (await features()).groups;
      return barbarian?.features.find(({ name }) => name === "Primal Knowledge")?.picks?.offers;
    };

    expect(await primalAt(9)).toEqual([expect.objectContaining({ fields: ["skills"], count: 1 })]);
    opened.charactersDb.$client.exec("DELETE FROM characters");
    expect(await primalAt(10)).toEqual([expect.objectContaining({ fields: ["skills"], count: 2 })]);
  });

  it("stops each class of a multiclass character at that class's own level", async () => {
    store(
      definitionWith({
        levels: [
          { class: FIGHTER },
          { class: BARBARIAN },
          { class: BARBARIAN },
          { class: BARBARIAN },
          { class: BARBARIAN },
        ],
      }),
    );
    const groups = (await features()).groups.filter(({ origin }) => origin === "class");

    expect(groups.map(({ name, features }) => [name, features.map((f) => f.name)])).toEqual([
      ["Fighter", ["Second Wind"]],
      ["Barbarian", ["Ability Score Improvement"]],
    ]);
  });

  it("adds Tasha's optional class features only where the table opted into them", async () => {
    store(definitionWith({ houseRules: { optionalClassFeatures: true } }));
    const [fighter, champion] = (await features()).groups;

    expect(fighter?.features.map(({ name }) => name)).toEqual([
      "Second Wind",
      "Ability Score Improvement",
      "Martial Versatility",
    ]);
    expect(champion?.features.map(({ name }) => name)).toEqual([
      "Improved Critical",
      "Tactical Variant",
    ]);
  });

  describe("a feature that offers a choice of features", () => {
    const totemSpirit = {
      name: "Totem Spirit",
      source: "PHB",
      className: "Barbarian",
      classSource: "PHB",
      subclass: { shortName: "Totem Warrior", source: "PHB" },
      level: 3,
    };
    const barbarian = (featureChoices: CharacterDefinition["featureChoices"]) =>
      definitionWith({
        levels: [
          { class: BARBARIAN },
          { class: BARBARIAN },
          { class: BARBARIAN, subclass: TOTEM_WARRIOR },
        ],
        featureChoices,
      });
    const totemFeatures = async () =>
      (await features()).groups.find(({ origin }) => origin === "subclass")?.features;

    it("lists the option taken right after its feature, and leaves out the rest", async () => {
      store(barbarian([{ feature: totemSpirit, options: [{ name: "Elk", source: "SCAG" }] }]));

      expect((await totemFeatures())?.map(({ name, source }) => [name, source])).toEqual([
        ["Totem Spirit", "PHB"],
        ["Elk", "SCAG"],
        ["Elk Stride", "SCAG"],
      ]);
    });

    it("lists the features an option offers only with that option taken", async () => {
      store(barbarian([{ feature: totemSpirit, options: [{ name: "Bear", source: "PHB" }] }]));

      expect((await totemFeatures())?.map(({ name }) => name)).toEqual(["Totem Spirit", "Bear"]);
    });

    it("carries what the feature offers, so the sheet can change the choice", async () => {
      store(barbarian([]));

      expect(await totemFeatures()).toEqual([
        {
          resolved: true,
          name: "Totem Spirit",
          source: "PHB",
          level: 3,
          entries: ["Totem Spirit text."],
          choice: {
            feature: totemSpirit,
            count: 1,
            options: [
              { name: "Bear", source: "PHB" },
              { name: "Elk", source: "SCAG" },
            ],
          },
        },
      ]);
    });

    it("applies a choice only to the feature whose whole key it names", async () => {
      const elsewhere = { ...totemSpirit, level: 6 };
      store(barbarian([{ feature: elsewhere, options: [{ name: "Bear", source: "PHB" }] }]));

      expect((await totemFeatures())?.map(({ name }) => name)).toEqual(["Totem Spirit"]);
    });

    it("marks a stored option the feature no longer offers rather than dropping it", async () => {
      store(barbarian([{ feature: totemSpirit, options: [{ name: "Owl", source: "PHB" }] }]));

      expect((await totemFeatures())?.find(({ resolved }) => !resolved)).toEqual({
        resolved: false,
        name: "Owl",
        source: "PHB",
        level: 3,
      });
    });
  });

  describe("a feature that follows another's choice", () => {
    const stormAura = {
      name: "Storm Aura",
      source: "XGE",
      className: "Barbarian",
      classSource: "PHB",
      subclass: { shortName: "Storm Herald", source: "XGE" },
      level: 3,
    };
    const stormHerald = (environment?: string) =>
      definitionWith({
        levels: [1, 2, 3, 4, 5, 6].map((level) =>
          level === 3 ? { class: BARBARIAN, subclass: STORM_HERALD } : { class: BARBARIAN },
        ),
        featureChoices: environment
          ? [{ feature: stormAura, options: [{ name: environment, source: "XGE" }] }]
          : [],
      });
    const stormFeatures = async () =>
      (await features()).groups
        .find(({ origin }) => origin === "subclass")
        ?.features.map(({ name, level }) => `${name} ${level}`);

    it("lists the environment chosen for Storm Aura at Storm Soul, asking nothing again", async () => {
      store(stormHerald("Sea"));

      expect(await stormFeatures()).toEqual(["Storm Aura 3", "Sea 3", "Storm Soul 6", "Sea 6"]);
      const soul = (await features()).groups
        .find(({ origin }) => origin === "subclass")
        ?.features.find(({ name }) => name === "Storm Soul");
      expect(soul).not.toHaveProperty("choice");
    });

    it("carries a changed environment through every feature that follows it", async () => {
      store(stormHerald("Desert"));

      expect(await stormFeatures()).toEqual([
        "Storm Aura 3",
        "Desert 3",
        "Storm Soul 6",
        "Desert 6",
      ]);
    });

    it("lists no environment at Storm Soul until Storm Aura's is chosen", async () => {
      store(stormHerald());

      expect(await stormFeatures()).toEqual(["Storm Aura 3", "Storm Soul 6"]);
    });
  });

  it("marks a reference that resolves to nothing rather than dropping it", async () => {
    store(
      definitionWith({
        levels: [{ class: { name: "Artificer", source: "TCE" } }],
        race: { name: "Owlin", source: "SCC" },
        subrace: undefined,
        feats: [{ ref: { name: "Lucky", source: "PHB" } }],
        optionalFeatures: [
          {
            ref: { homebrewId: "gone" },
            featureType: "EI",
            grantedBy: { kind: "class", ref: FIGHTER },
          },
        ],
      }),
    );
    const { groups } = await features();

    expect(groups).toEqual([
      {
        origin: "class",
        name: "Artificer",
        class: { name: "Artificer", source: "TCE" },
        features: [{ resolved: false, name: "Artificer", source: "TCE" }],
      },
      {
        origin: "race",
        name: "Owlin",
        features: [{ resolved: false, name: "Owlin", source: "SCC" }],
      },
      expect.objectContaining({ origin: "background" }),
      { origin: "feat", features: [{ resolved: false, name: "Lucky", source: "PHB" }] },
      {
        origin: "optionalFeature",
        features: [{ resolved: false, name: "Homebrew", featureType: "EI" }],
      },
    ]);
  });

  it("resolves a homebrew feat and leaves out a background that flags no feature", async () => {
    insertHomebrewFeat(opened.homebrewDb, "hb", {
      name: "Tavern Brawler Plus",
      edition: "classic",
      entries: ["You brawl."],
    });
    store(
      definitionWith({
        background: { name: "Sage", source: "XPHB" },
        feats: [{ ref: { homebrewId: "hb" } }],
        optionalFeatures: [],
      }),
    );
    const { groups } = await features();

    expect(groups.map(({ origin }) => origin)).toEqual(["class", "subclass", "race", "feat"]);
    expect(groups[3]?.features).toEqual([
      { resolved: true, name: "Tavern Brawler Plus", entries: ["You brawl."] },
    ]);
  });

  it("resolves a homebrew optional feature under the type it was picked as", async () => {
    insertHomebrewOptionalFeature(opened.homebrewDb, "ho", {
      name: "Grave Sight",
      edition: "classic",
      featureType: ["EI"],
      entries: ["You see the dead."],
    });
    store(
      definitionWith({
        optionalFeatures: [
          {
            ref: { homebrewId: "ho" },
            featureType: "EI",
            grantedBy: { kind: "class", ref: FIGHTER },
          },
        ],
      }),
    );
    const { groups } = await features();

    expect(groups.find(({ origin }) => origin === "optionalFeature")?.features).toEqual([
      { resolved: true, name: "Grave Sight", featureType: "EI", entries: ["You see the dead."] },
    ]);
  });

  it("lists a homebrew class's features up to the character's level, and none once removed", async () => {
    insertHomebrewClass(opened.homebrewDb, "hc", {
      name: "Warden",
      edition: "classic",
      hd: { number: 1, faces: 10 },
    });
    const feature = (name: string, level: number) => ({ name, level, entries: [`${name}.`] });
    replaceHomebrewClassFeatures(opened.homebrewDb, "hc", [
      feature("Second Wind", 1),
      feature("Action Surge", 2),
      feature("Indomitable", 9),
    ]);
    const levels = [{ class: { homebrewId: "hc" } }, { class: { homebrewId: "hc" } }];
    store(definitionWith({ levels }));
    const listed = async () =>
      (await features()).groups.find(({ origin }) => origin === "class")?.features;

    expect(await listed()).toEqual([
      { resolved: true, name: "Second Wind", level: 1, entries: ["Second Wind."] },
      { resolved: true, name: "Action Surge", level: 2, entries: ["Action Surge."] },
    ]);

    replaceHomebrewClassFeatures(opened.homebrewDb, "hc", []);
    expect(await listed()).toBeUndefined();
  });

  it("lists the features of a homebrew class cited by name and source", async () => {
    insertHomebrewClass(opened.homebrewDb, "hc", {
      name: "Warden",
      edition: "classic",
      hd: { number: 1, faces: 10 },
    });
    replaceHomebrewClassFeatures(opened.homebrewDb, "hc", [
      { name: "Second Wind", level: 1, entries: ["Second Wind."] },
    ]);
    const warden = { name: "warden", source: "HB" };
    store(definitionWith({ levels: [{ class: warden }] }));

    expect((await features()).groups.find(({ origin }) => origin === "class")).toEqual({
      origin: "class",
      name: "warden",
      class: warden,
      features: [{ resolved: true, name: "Second Wind", level: 1, entries: ["Second Wind."] }],
    });
  });

  it("lists a homebrew subclass's features up to the class's level, each at its own", async () => {
    insertHomebrewSubclass(opened.homebrewDb, "hs", {
      name: "Storm Knight",
      edition: "classic",
      parent: FIGHTER,
    });
    const feature = (name: string, level: number) => ({ name, level, entries: [`${name}.`] });
    replaceHomebrewSubclassFeatures(opened.homebrewDb, "hs", [
      feature("Thunder Strike", 3),
      feature("Gale Step", 4),
      feature("Eye of the Storm", 7),
    ]);
    const subclass = { homebrewId: "hs" };
    store(
      definitionWith({
        levels: [
          { class: FIGHTER },
          { class: FIGHTER },
          { class: FIGHTER, subclass },
          { class: FIGHTER },
          { class: BARBARIAN },
        ],
      }),
    );

    expect((await features()).groups.find(({ origin }) => origin === "subclass")).toEqual({
      origin: "subclass",
      name: "Storm Knight",
      class: FIGHTER,
      features: [
        { resolved: true, name: "Thunder Strike", level: 3, entries: ["Thunder Strike."] },
        { resolved: true, name: "Gale Step", level: 4, entries: ["Gale Step."] },
      ],
    });
  });

  it("marks a homebrew subclass whose row is gone unresolved", async () => {
    store(
      definitionWith({
        levels: [
          { class: FIGHTER },
          { class: FIGHTER },
          { class: FIGHTER, subclass: { homebrewId: "gone" } },
        ],
      }),
    );

    expect((await features()).groups.find(({ origin }) => origin === "subclass")).toEqual({
      origin: "subclass",
      name: "Homebrew",
      class: FIGHTER,
      features: [{ resolved: false, name: "Homebrew" }],
    });
  });

  it("leaves the stamped source off a homebrew race's traits", async () => {
    insertHomebrewRace(opened.homebrewDb, "hr", {
      name: "Duskling",
      edition: "classic",
      size: ["M"],
      speed: 30,
      entries: [{ type: "entries", name: "Dusksight", entries: ["You see in dusk."] }],
    });
    store(definitionWith({ race: { homebrewId: "hr" } }));
    const { groups } = await features();

    expect(groups.find(({ origin }) => origin === "race")?.features).toEqual([
      {
        resolved: true,
        name: "Dusksight",
        entries: ["You see in dusk."],
        usesKey: "trait|homebrew|hr|Dusksight",
      },
    ]);
  });

  it("names a homebrew subrace beside its race and lists its traits after the race's", async () => {
    insertHomebrewRace(opened.homebrewDb, "hr", {
      name: "Duskling",
      edition: "classic",
      size: ["M"],
      speed: 30,
      entries: [{ type: "entries", name: "Dusksight", entries: ["You see in dusk."] }],
    });
    insertHomebrewSubrace(opened.homebrewDb, "hs", {
      name: "Moon",
      edition: "classic",
      parent: { raceId: "hr" },
      entries: [{ type: "entries", name: "Moonlit", entries: ["You glow."] }],
    });
    store(definitionWith({ race: { homebrewId: "hr" }, subrace: { homebrewId: "hs" } }));

    expect((await features()).groups.find(({ origin }) => origin === "race")).toEqual({
      origin: "race",
      name: "Duskling (Moon)",
      features: [
        {
          resolved: true,
          name: "Dusksight",
          entries: ["You see in dusk."],
          usesKey: "trait|homebrew|hr|Dusksight",
        },
        {
          resolved: true,
          name: "Moonlit",
          entries: ["You glow."],
          usesKey: "trait|homebrew|hr|Moonlit",
        },
      ],
    });
  });

  it("keys a homebrew subrace's trait apart from its race's trait of the same name", async () => {
    const keen = { type: "entries", name: "Keen Senses", entries: ["You notice."] };
    insertHomebrewRace(opened.homebrewDb, "hr", {
      name: "Harrier",
      edition: "classic",
      size: ["M"],
      speed: 30,
      entries: [keen],
    });
    insertHomebrewSubrace(opened.homebrewDb, "hs", {
      name: "Alert",
      edition: "classic",
      parent: { raceId: "hr" },
      entries: [{ ...keen, mechanics: [{ kind: "uses", count: 2, reset: "short" }] }],
    });
    store(definitionWith({ race: { homebrewId: "hr" }, subrace: { homebrewId: "hs" } }));

    const traits = (await features()).groups.find(({ origin }) => origin === "race")?.features;
    expect(traits?.map((trait) => trait.resolved && trait.usesKey)).toEqual([
      "trait|homebrew|hr|Keen Senses",
      "trait|homebrew|hr|1|Keen Senses",
    ]);
  });

  it("puts a homebrew subrace's trait in place of the race trait it stands in for", async () => {
    insertHomebrewRace(opened.homebrewDb, "hr", {
      name: "Duskling",
      edition: "classic",
      size: ["M"],
      speed: 30,
      entries: [
        { type: "entries", name: "Dusksight", entries: ["You see in dusk."] },
        { type: "entries", name: "Hardy", entries: ["You endure."] },
      ],
    });
    insertHomebrewSubrace(opened.homebrewDb, "hs", {
      name: "Keen",
      edition: "classic",
      parent: { raceId: "hr" },
      entries: [
        {
          type: "entries",
          name: "Nightsight",
          data: { overwrite: "Dusksight" },
          entries: ["You see in the dark."],
        },
      ],
    });
    store(definitionWith({ race: { homebrewId: "hr" }, subrace: { homebrewId: "hs" } }));

    const traits = (await features()).groups.find(({ origin }) => origin === "race")?.features;
    expect(traits?.map((trait) => trait.name)).toEqual(["Nightsight", "Hardy"]);
  });

  it("lists a homebrew background's flagged entries, named or not, as its features", async () => {
    insertHomebrewBackground(opened.homebrewDb, "hbg", {
      name: "Wayfarer",
      edition: "classic",
      entries: [
        "A wanderer.",
        { type: "entries", name: "Feature: Open Road", data: { isFeature: true }, entries: ["A"] },
        { type: "entries", data: { isFeature: true }, entries: ["B"] },
        { type: "entries", name: "Unflagged", entries: ["C"] },
      ],
    });
    store(definitionWith({ background: { homebrewId: "hbg" } }));
    const { groups } = await features();

    expect(groups.find(({ origin }) => origin === "background")?.features).toEqual([
      { resolved: true, name: "Open Road", entries: ["A"] },
      { resolved: true, name: "Wayfarer", entries: ["B"] },
    ]);
  });

  it("reads nothing off a homebrew background that the background's field reference leaves out", () => {
    const read = new Set<string>();
    const entry = new Proxy(
      {
        name: "Wayfarer",
        source: "Homebrew",
        entries: [{ type: "entries", name: "Open Road", data: { isFeature: true }, entries: [] }],
      },
      {
        get(target, key, receiver) {
          if (typeof key === "string") read.add(key);
          return Reflect.get(target, key, receiver);
        },
      },
    );
    backgroundEntryGroup(entry, { homebrewId: "hbg" });
    // The server stamps `source`, so no table writes it.
    const unlisted = [...read].filter(
      (key) => key !== "source" && !(key in appliedBackgroundFieldsSchema.shape),
    );
    expect(unlisted).toEqual([]);
  });

  it("reads nothing off a homebrew feat that the feat's field reference leaves out", () => {
    const read = new Set<string>();
    const entry = new Proxy(
      { name: "Ironbound", source: "Homebrew", entries: ["Your skin toughens."] },
      {
        get(target, key, receiver) {
          if (typeof key === "string") read.add(key);
          return Reflect.get(target, key, receiver);
        },
      },
    );
    rowFeature(entry, { homebrewId: "hft" }, { level: 4 });
    // The server stamps `source`, so no table writes it.
    const unlisted = [...read].filter(
      (key) => key !== "source" && !(key in appliedFeatFieldsSchema.shape),
    );
    expect(unlisted).toEqual([]);
  });
});
