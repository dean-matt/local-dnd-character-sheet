import { describe, expect, it } from "vitest";
import {
  type CharacterDefinition,
  type Counterpart,
  changeEdition,
  characterDefinitionSchema,
  type EditionPick,
  editionPickKey,
  editionPicks,
  IMPROVEMENT_FEAT,
} from "./index.ts";

const phb = (name: string) => ({ name, source: "PHB" });
const xphb = (name: string) => ({ name, source: "XPHB" });

const classic: CharacterDefinition = characterDefinitionSchema.parse({
  name: "Tamsin",
  edition: "classic",
  levels: [
    { class: phb("Fighter"), rolled: 10, typed: true },
    { class: phb("Fighter"), rolled: 7 },
    { class: phb("Fighter"), subclass: phb("Champion"), rolled: 4 },
    { class: phb("Fighter"), rolled: 9 },
  ],
  race: phb("Elf"),
  subrace: phb("High"),
  background: phb("Soldier"),
  abilityScores: { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 },
  abilityIncreases: [
    { ability: "dex", amount: 2, grantedBy: "race" },
    { ability: "str", amount: 2, grantedBy: "class", level: 4 },
  ],
  proficiencies: {
    savingThrows: ["str", "con"],
    skills: [
      { ref: phb("Athletics"), level: "proficient" },
      { ref: { name: "Juggling", source: "HB" }, level: "proficient" },
    ],
    armor: ["Light"],
    weapons: ["Martial"],
    tools: [],
    languages: [phb("Common"), phb("Elvish")],
  },
  inventory: [
    { ref: phb("Backpack"), id: "pack" },
    { ref: phb("Rope"), inside: "pack" },
    { ref: phb("Longsword"), equipped: true },
    { ref: { homebrewId: "hb-1" } },
  ],
  spells: [
    { ref: phb("Fire Bolt"), pickedFor: { kind: "race", ref: phb("Elf") } },
    { ref: phb("Dancing Lights"), granted: true, prepared: true },
  ],
  feats: [{ ref: phb("Alert"), grantedBy: { kind: "class", ref: phb("Fighter") }, level: 6 }],
  money: { gold: 12 },
  appearance: { eyes: "green" },
  backstory: { story: "Once a soldier." },
  notes: [{ id: "a", title: "Debts", notes: [{ id: "b", text: "50 gp" }] }],
  overrides: { "skills.Athletics|PHB.modifier": 7 },
});

/** The counterpart map `rows` names, each pick's row under the other edition. */
const found = (rows: [EditionPick, Counterpart | null][]) =>
  new Map(rows.map(([pick, to]) => [editionPickKey(pick), to]));

/** Every pick of `classic` whose `XPHB` row shares its name, as `/counterparts` answers. */
const toOne = found(
  editionPicks(classic).map((pick) => [
    pick,
    ["Backpack", "Rope", "Longsword", "Common", "Elvish", "Athletics", "Fighter", "Elf"].includes(
      pick.ref.name,
    ) ||
    (pick.type === "subclass" && pick.ref.name === "Champion") ||
    pick.ref.name === "Soldier" ||
    pick.ref.name === "Alert" ||
    pick.ref.name === "Fire Bolt"
      ? xphb(pick.ref.name)
      : null,
  ]),
);

describe("editionPicks", () => {
  it("names each catalog row once, the homebrew ones and the granted spells left out", () => {
    expect(editionPicks(classic).map(editionPickKey)).toEqual([
      "class|Fighter|PHB|",
      "subclass|Champion|PHB|Fighter",
      "race|Elf|PHB|",
      "subrace|High|PHB|Elf",
      "background|Soldier|PHB|",
      "feat|Alert|PHB|",
      "spell|Fire Bolt|PHB|",
      "item|Backpack|PHB|",
      "item|Rope|PHB|",
      "item|Longsword|PHB|",
      "skill|Athletics|PHB|",
      "language|Common|PHB|",
      "language|Elvish|PHB|",
    ]);
  });
});

describe("changeEdition", () => {
  it("points each pick at its counterpart, its grantors and overrides following", () => {
    const { definition } = changeEdition(classic, "one", toOne);
    expect(definition.edition).toBe("one");
    expect(definition.levels.map((level) => level.class)).toEqual(Array(4).fill(xphb("Fighter")));
    expect(definition.levels[2]?.subclass).toEqual(xphb("Champion"));
    expect(definition.race).toEqual(xphb("Elf"));
    expect(definition.background).toEqual(xphb("Soldier"));
    expect(definition.inventory.map((entry) => entry.ref)).toEqual([
      xphb("Backpack"),
      xphb("Rope"),
      xphb("Longsword"),
      { homebrewId: "hb-1" },
    ]);
    expect(definition.proficiencies.skills.map((skill) => skill.ref)).toEqual([
      xphb("Athletics"),
      { name: "Juggling", source: "HB" },
    ]);
    expect(definition.proficiencies.languages).toEqual([xphb("Common"), xphb("Elvish")]);
    expect(definition.feats).toContainEqual({
      ref: xphb("Alert"),
      grantedBy: { kind: "class", ref: xphb("Fighter") },
      level: 6,
    });
    expect(definition.spells).toEqual([
      { ref: xphb("Fire Bolt"), prepared: false, pickedFor: { kind: "race", ref: xphb("Elf") } },
    ]);
    expect(definition.overrides).toEqual({ "skills.Athletics|XPHB.modifier": 7 });
  });

  it("lists each pick with no counterpart and keeps it until the player resolves it", () => {
    const { definition, unresolved, kept } = changeEdition(classic, "one", toOne);
    expect(unresolved.map(editionPickKey)).toEqual(["subrace|High|PHB|Elf"]);
    expect(definition.subrace).toEqual(phb("High"));
    expect(kept).toEqual([
      { type: "item", ref: { homebrewId: "hb-1" } },
      { type: "skill", ref: { name: "Juggling", source: "HB" } },
    ]);
  });

  it("replaces or removes a pick as the player chose", () => {
    const high: EditionPick = { type: "subrace", ref: phb("High"), parent: "Elf" };
    const longsword: EditionPick = { type: "item", ref: phb("Longsword") };
    const backpack: EditionPick = { type: "item", ref: phb("Backpack") };
    const removed = changeEdition(
      classic,
      "one",
      toOne,
      new Map([
        [editionPickKey(high), null],
        [editionPickKey(longsword), xphb("Shortsword")],
        [editionPickKey(backpack), null],
      ]),
    );
    expect(removed.unresolved).toEqual([]);
    expect(removed.definition.subrace).toBeUndefined();
    expect(removed.definition.inventory).toEqual([
      expect.objectContaining({ ref: xphb("Rope") }),
      expect.objectContaining({ ref: xphb("Shortsword"), equipped: true }),
      expect.objectContaining({ ref: { homebrewId: "hb-1" } }),
    ]);
    expect(removed.definition.inventory[0]).not.toHaveProperty("inside");
    expect(() => characterDefinitionSchema.parse(removed.definition)).not.toThrow();
  });

  it("drops what a row granted and the weapon masteries a classic character has none of", () => {
    const one = changeEdition(classic, "one", toOne).definition;
    expect(one.spells.some((spell) => spell.granted)).toBe(false);

    const back = changeEdition(
      { ...one, weaponMasteries: [xphb("Longsword")] },
      "classic",
      new Map(),
    );
    expect(back.definition.weaponMasteries).toEqual([]);
  });

  it("takes a classic improvement as the 2024 feat, and the feat back as the improvement", () => {
    const one = changeEdition(classic, "one", toOne).definition;
    expect(one.feats).toContainEqual({
      ref: IMPROVEMENT_FEAT,
      grantedBy: { kind: "class", ref: xphb("Fighter") },
      level: 4,
    });
    expect(one.abilityIncreases).toContainEqual({
      ability: "str",
      amount: 2,
      grantedBy: "feat",
      level: 4,
    });

    const back = changeEdition(one, "classic", new Map()).definition;
    expect(back.feats.map((feat) => feat.ref)).not.toContainEqual(IMPROVEMENT_FEAT);
    expect(back.abilityIncreases).toContainEqual({
      ability: "str",
      amount: 2,
      grantedBy: "class",
      level: 4,
    });
  });

  it("leaves hit points, scores, money, notes, appearance and backstory as they were", () => {
    const { definition } = changeEdition(classic, "one", toOne);
    expect(definition.levels.map(({ rolled, typed }) => ({ rolled, typed }))).toEqual(
      classic.levels.map(({ rolled, typed }) => ({ rolled, typed })),
    );
    for (const field of ["abilityScores", "money", "notes", "appearance", "backstory"] as const)
      expect(definition[field]).toEqual(classic[field]);
  });

  it("takes with a removed row what it granted, the increases and overrides it held", () => {
    const variant: CharacterDefinition = {
      ...classic,
      subrace: phb("Variant"),
      race: phb("Human"),
      abilityIncreases: [
        ...classic.abilityIncreases,
        { ability: "dex", amount: 1, grantedBy: "feat", level: 6 },
      ],
      feats: [
        ...classic.feats,
        {
          ref: phb("Magic Initiate"),
          grantedBy: { kind: "subrace", ref: phb("Variant"), race: phb("Human") },
        },
      ],
      spells: [
        ...classic.spells,
        {
          ref: phb("Guidance"),
          prepared: false,
          pickedFor: { kind: "feat", ref: phb("Magic Initiate") },
        },
      ],
      spellBlocks: [{ grantor: { kind: "feat", ref: phb("Magic Initiate") }, block: 1 }],
      overrides: { ...classic.overrides, "feats.Alert|PHB.note": "x" },
    };
    const subrace: EditionPick = { type: "subrace", ref: phb("Variant"), parent: "Human" };
    const alert: EditionPick = { type: "feat", ref: phb("Alert") };
    const { definition, unresolved } = changeEdition(
      variant,
      "one",
      found([[{ type: "race", ref: phb("Human") }, xphb("Human")]]),
      new Map([
        [editionPickKey(subrace), null],
        [editionPickKey(alert), null],
      ]),
    );
    expect(definition.subrace).toBeUndefined();
    expect(definition.feats.map((feat) => feat.ref)).toEqual([IMPROVEMENT_FEAT]);
    expect(definition.abilityIncreases).not.toContainEqual(
      expect.objectContaining({ grantedBy: "feat", level: 6 }),
    );
    expect(definition.spells.map((spell) => spell.ref)).not.toContainEqual(phb("Guidance"));
    expect(definition.spellBlocks).toEqual([]);
    expect(definition.overrides).not.toHaveProperty(["feats.Alert|PHB.note"]);
    expect(unresolved.map((pick) => pick.type)).not.toContain("feat");
  });

  it("moves a fighting style between the option list and the feat list with its edition", () => {
    const style: CharacterDefinition = {
      ...classic,
      optionalFeatures: [
        {
          ref: phb("Archery"),
          featureType: "FS:F",
          grantedBy: { kind: "class", ref: phb("Fighter") },
          level: 1,
        },
      ],
    };
    const archery: EditionPick = { type: "optionalFeature", ref: phb("Archery") };
    const one = changeEdition(
      style,
      "one",
      new Map<string, Counterpart | null>([
        ...toOne,
        [editionPickKey(archery), { ...xphb("Archery"), as: "feat" }],
      ]),
    );
    expect(one.unresolved.map(editionPickKey)).not.toContain(editionPickKey(archery));
    expect(one.definition.optionalFeatures).toEqual([]);
    expect(one.definition.feats).toContainEqual({
      ref: xphb("Archery"),
      grantedBy: { kind: "class", ref: xphb("Fighter") },
      level: 1,
    });

    const back = changeEdition(
      one.definition,
      "classic",
      new Map<string, Counterpart | null>([
        [
          editionPickKey({ type: "feat", ref: xphb("Archery") }),
          { ...phb("Archery"), as: "optionalFeature", featureTypes: ["FS:R", "FS:F"] },
        ],
        [editionPickKey({ type: "class", ref: xphb("Fighter") }), phb("Fighter")],
      ]),
    );
    expect(back.definition.optionalFeatures).toEqual([
      {
        ref: phb("Archery"),
        featureType: "FS:F",
        grantedBy: { kind: "class", ref: phb("Fighter") },
        level: 1,
      },
    ]);
    expect(back.definition.feats.map((feat) => feat.ref)).not.toContainEqual(phb("Archery"));
  });

  it("names the class a replaced class's subclass must now sit under", () => {
    const fighter: EditionPick = { type: "class", ref: phb("Fighter") };
    const counterparts = new Map(toOne);
    counterparts.set(editionPickKey(fighter), null);
    counterparts.set(
      editionPickKey({ type: "subclass", ref: phb("Champion"), parent: "Fighter" }),
      null,
    );
    const { unresolved } = changeEdition(
      classic,
      "one",
      counterparts,
      new Map([[editionPickKey(fighter), xphb("Barbarian")]]),
    );
    expect(unresolved).toContainEqual({
      type: "subclass",
      ref: phb("Champion"),
      parent: "Fighter",
      under: "Barbarian",
    });
  });

  it("moves a class feature's choices and spell picks to the feature the mover names", () => {
    const expertise = {
      name: "Expertise",
      source: "PHB",
      className: "Fighter",
      classSource: "PHB",
      level: 1,
    };
    const withChoices: CharacterDefinition = {
      ...classic,
      featureChoices: [
        { feature: expertise, options: [], picks: { expertise: ["Athletics"] } },
        { feature: { ...expertise, name: "Gone" }, options: [phb("Bear")] },
      ],
      spells: [
        ...classic.spells,
        {
          ref: phb("Shield"),
          prepared: false,
          pickedFor: {
            kind: "classFeature",
            ref: phb("Secrets"),
            class: phb("Fighter"),
            level: 3,
          },
        },
      ],
    };
    const mover = (feature: typeof expertise) =>
      feature.name === "Gone"
        ? undefined
        : { ...feature, source: "XPHB", classSource: "XPHB", level: feature.level + 1 };
    const { definition, rechoose } = changeEdition(withChoices, "one", toOne, new Map(), mover);
    expect(definition.featureChoices[0]?.feature).toEqual({
      ...expertise,
      source: "XPHB",
      classSource: "XPHB",
      level: 2,
    });
    expect(definition.featureChoices[1]?.feature.name).toBe("Gone");
    expect(
      definition.spells.find((spell) => "name" in spell.ref && spell.ref.name === "Shield")
        ?.pickedFor,
    ).toEqual({
      kind: "classFeature",
      ref: xphb("Secrets"),
      class: xphb("Fighter"),
      level: 4,
    });
    expect(rechoose).toEqual(["Gone"]);
  });

  it("lists nothing to choose again for a class or subclass the player replaced", () => {
    const withChoices: CharacterDefinition = {
      ...classic,
      featureChoices: [
        {
          feature: {
            name: "Fighting Style",
            source: "PHB",
            className: "Fighter",
            classSource: "PHB",
            level: 1,
          },
          options: [phb("Archery")],
        },
        {
          feature: {
            name: "Improved Critical",
            source: "PHB",
            className: "Fighter",
            classSource: "PHB",
            subclass: { shortName: "Champion", source: "PHB" },
            level: 3,
          },
          options: [phb("Bear")],
        },
      ],
    };
    const fighter: EditionPick = { type: "class", ref: phb("Fighter") };
    const champion: EditionPick = { type: "subclass", ref: phb("Champion"), parent: "Fighter" };
    const kept = changeEdition(withChoices, "one", toOne);
    expect(kept.rechoose).toEqual(["Fighting Style", "Improved Critical"]);
    const swapped = changeEdition(
      withChoices,
      "one",
      toOne,
      new Map([[editionPickKey(champion), xphb("Battle Master")]]),
    );
    expect(swapped.rechoose).toEqual(["Fighting Style"]);
    const replaced = changeEdition(
      withChoices,
      "one",
      new Map([...toOne, [editionPickKey(fighter), null]]),
      new Map([[editionPickKey(fighter), xphb("Barbarian")]]),
    );
    expect(replaced.rechoose).toEqual([]);
  });
});
