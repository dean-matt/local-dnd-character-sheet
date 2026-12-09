import { describe, expect, it } from "vitest";
import {
  type CharacterDefinition,
  type CharacterState,
  changePhrases,
  defaultCharacterState,
  describeChange,
  describeStateChange,
  stateChangePhrases,
} from "./index.ts";
import { definition } from "./test/vex.ts";

const edit = (change: Partial<CharacterDefinition>): CharacterDefinition => ({
  ...structuredClone(definition),
  ...change,
});

describe("describeChange", () => {
  it("is null where nothing changed", () => {
    expect(describeChange(definition, structuredClone(definition))).toBeNull();
  });

  it("names an ability score by its ability, with both values", () => {
    const after = edit({ abilityScores: { ...definition.abilityScores, cha: 18 } });
    expect(describeChange(definition, after)).toEqual({
      paths: ["abilityScores.cha"],
      describedAs: "Charisma 17 to 18",
    });
  });

  it("names a backstory box by the label the sheet gives it", () => {
    const story = edit({ backstory: { ...definition.backstory, story: "Born" } });
    expect(describeChange(definition, story)?.describedAs).toBe("Backstory set to Born");
    const traits = edit({ backstory: { ...definition.backstory, personalityTraits: "Wry" } });
    expect(describeChange(definition, traits)?.describedAs).toBe("Personality traits set to Wry");
  });

  it("names the item and field of a single inventory entry's edit", () => {
    const after = edit({
      inventory: definition.inventory.map((entry, at) =>
        at === 0 ? { ...entry, grip: "two-handed" as const } : entry,
      ),
    });
    expect(describeChange(definition, after)).toEqual({
      paths: ["inventory.0.grip"],
      describedAs: "Dagger grip set to two-handed",
    });
  });

  it("names a whole section where the list changed length", () => {
    const after = edit({ inventory: definition.inventory.slice(1) });
    expect(describeChange(definition, after)?.describedAs).toBe("Inventory edited");
  });

  it("reads an override key as words, and a cleared one as cleared", () => {
    const set = edit({ overrides: { "skills.Stealth|XPHB.modifier": 9 } });
    expect(describeChange(definition, set)?.describedAs).toBe(
      "Skills Stealth modifier override set to 9",
    );
    expect(describeChange(set, definition)?.describedAs).toBe(
      "Skills Stealth modifier override cleared",
    );
    const attack = edit({ overrides: { "attacks.catalog|Dagger|XPHB#0.attackBonus": 7 } });
    expect(describeChange(definition, attack)?.describedAs).toBe(
      "Attacks Dagger attack bonus override set to 7",
    );
  });

  it("reads a first note as set and an emptied one as cleared, naming its section", () => {
    const notes = (text: string) =>
      edit({ notes: [{ id: "s", title: "Debts", notes: [{ id: "n", text }] }] });
    expect(describeChange(notes(""), notes("Buy rope"))).toEqual({
      paths: ["notes.s.n"],
      describedAs: "Debts note set to Buy rope",
    });
    expect(describeChange(notes("Buy rope"), notes(""))?.describedAs).toBe("Debts note cleared");
  });

  it("says edited rather than quoting long text", () => {
    const [debts] = definition.notes;
    if (!debts) throw new Error("the fixture holds a section");
    const after = edit({
      notes: [{ ...debts, notes: debts.notes.map((note) => ({ ...note, text: "x".repeat(41) })) }],
    });
    expect(describeChange(definition, after)?.describedAs).toBe("Debts note edited");
  });

  it("names a retitled section by both titles, and an untitled section's note as a note", () => {
    const titled = (title: string) =>
      edit({ notes: [{ id: "s", title, notes: [{ id: "n", text: "Rope" }] }] });
    expect(describeChange(titled("Debts"), titled("Loans"))).toEqual({
      paths: ["notes.s.title"],
      describedAs: "Notes section Debts to Loans",
    });
    const untitled = edit({
      notes: [{ id: "s", title: "", notes: [{ id: "n", text: "Pitons" }] }],
    });
    expect(describeChange(titled(""), untitled)?.describedAs).toBe("Note Rope to Pitons");
  });

  it("reads a section or note added or removed as the notes edited", () => {
    const added = edit({ notes: [...definition.notes, { id: "new", title: "", notes: [] }] });
    expect(describeChange(definition, added)).toEqual({
      paths: ["notes"],
      describedAs: "Notes edited",
    });
    const emptied = edit({ notes: definition.notes.map((section) => ({ ...section, notes: [] })) });
    expect(describeChange(definition, emptied)?.paths).toEqual(["notes"]);
  });

  it("counts past three changes rather than listing them", () => {
    const after = edit({
      name: "Nyx",
      abilityScores: { ...definition.abilityScores, str: 9, dex: 17, con: 15 },
    });
    expect(describeChange(definition, after)?.describedAs).toBe(
      "Name Vex to Nyx, Strength 8 to 9 and 2 more changes",
    );
    expect(changePhrases(definition, after)).toEqual([
      "Name Vex to Nyx",
      "Strength 8 to 9",
      "Dexterity 16 to 17",
      "Constitution 14 to 15",
    ]);
  });
});

describe("describeStateChange", () => {
  const state = defaultCharacterState();
  const slot = { level: 1, total: 4, expended: 1 };

  it("is null where nothing changed", () => {
    expect(describeStateChange(state, structuredClone(state))).toBeNull();
  });

  it("names each field with both values, reading null hit points as full", () => {
    const after: CharacterState = {
      ...state,
      hitPoints: { current: 7, temporary: 5 },
      deathSaves: { successes: 0, failures: 2 },
      exhaustion: 1,
    };
    expect(stateChangePhrases(state, after)).toEqual([
      "Hit points full to 7",
      "Temporary hit points 0 to 5",
      "Death save failures 0 to 2",
      "Exhaustion 0 to 1",
    ]);
    expect(describeStateChange(state, after)).toBe(
      "Hit points full to 7, Temporary hit points 0 to 5 and 2 more changes",
    );
  });

  it("records a change its phrase does not show, as the field edited", () => {
    const before: CharacterState = {
      ...state,
      pactSlots: { ...slot, level: 2 },
      conditions: [{ name: "Poisoned", source: "PHB" }],
      resources: [{ name: "Rage", current: 3, maximum: 3, resetsOn: "long" }],
    };
    const after: CharacterState = {
      ...before,
      pactSlots: { ...slot, level: 3 },
      conditions: [{ name: "Poisoned", source: "XPHB" }],
      resources: [{ name: "Rage", current: 3, maximum: 3, resetsOn: "short" }],
    };
    expect(stateChangePhrases(before, after)).toEqual([
      "Pact slots edited",
      "Conditions edited",
      "Rage edited",
    ]);
  });

  it("names a pool, slot or resource by its key with what is left of it", () => {
    const before: CharacterState = {
      ...state,
      hitDice: [{ die: 10, total: 2, remaining: 0 }],
      spellSlots: [slot],
      pactSlots: { ...slot, expended: 2 },
      resources: [{ name: "Rage", current: 0, maximum: 3, resetsOn: "long" }],
      conditions: [{ name: "Poisoned", source: "XPHB" }],
    };
    const after: CharacterState = {
      ...before,
      hitDice: [{ die: 10, total: 2, remaining: 1 }],
      spellSlots: [{ ...slot, expended: 0 }],
      pactSlots: { ...slot, expended: 0 },
      resources: [{ name: "Rage", current: 3, maximum: 3, resetsOn: "long" }],
      conditions: [],
    };
    expect(stateChangePhrases(before, after)).toEqual([
      "d10 hit dice 0 of 2 to 1 of 2",
      "Level 1 spell slots 3 of 4 to 4 of 4",
      "Pact slots 2 of 4 to 4 of 4",
      "Conditions cleared",
      "Rage 0 of 3 to 3 of 3",
    ]);
  });

  it("names a class resource by its key, an unlimited one by what is spent", () => {
    const barbarian = { name: "Barbarian", source: "PHB" };
    const before: CharacterState = {
      ...state,
      classResources: [
        { class: barbarian, key: "rages", maximum: 3, expended: 1 },
        { class: { name: "Monk", source: "PHB" }, key: "ki_points", maximum: null, expended: 0 },
      ],
    };
    const after: CharacterState = {
      ...before,
      classResources: [
        { class: barbarian, key: "rages", maximum: 3, expended: 2 },
        { class: { name: "Monk", source: "PHB" }, key: "ki_points", maximum: null, expended: 1 },
      ],
    };
    expect(stateChangePhrases(before, after)).toEqual([
      "Rages 2 of 3 to 1 of 3",
      "Ki points 0 spent to 1 spent",
    ]);
  });

  it("names a feature's uses by the feature, with what is spent", () => {
    const key = "trait|catalog|Half-Orc|PHB|Relentless Endurance";
    const spent: CharacterState = { ...state, featureUses: [{ key, expended: 1 }] };
    expect(stateChangePhrases({ ...state, featureUses: [] }, spent)).toEqual([
      "Relentless Endurance uses set to 1 spent",
    ]);
  });

  it("names an item's charges by what is spent", () => {
    const spent: CharacterState = { ...state, itemCharges: [{ id: "wand", expended: 2 }] };
    expect(stateChangePhrases(state, spent)).toEqual(["Item charges set to 2 spent"]);
    expect(stateChangePhrases(spent, state)).toEqual(["Item charges cleared"]);
  });

  it("names a companion's damage by its feature", () => {
    const hurt: CharacterState = {
      ...state,
      companionDamage: [
        {
          key: "Steel Defender|TCE|Artificer|TCE|Battle Smith|TCE|3",
          creature: { name: "Steel Defender", source: "TCE" },
          damage: 4,
        },
      ],
    };
    expect(stateChangePhrases(state, hurt)).toEqual(["Steel Defender damage set to 4"]);
    expect(stateChangePhrases(hurt, state)).toEqual(["Steel Defender damage cleared"]);
  });

  it("names a summoned creature by its name, added, hurt and dismissed", () => {
    const wolf = {
      id: "a",
      creature: { name: "Wolf", source: "MM" },
      name: "Grey",
      hitPoints: { current: 11, maximum: 11 },
    };
    const summoned: CharacterState = { ...state, summons: [wolf] };
    const hurt: CharacterState = {
      ...state,
      summons: [{ ...wolf, hitPoints: { current: 4, maximum: 11 } }],
    };
    expect(stateChangePhrases(state, summoned)).toEqual(["Grey set to 11 of 11 hit points"]);
    expect(stateChangePhrases(summoned, hurt)).toEqual([
      "Grey 11 of 11 hit points to 4 of 11 hit points",
    ]);
    expect(stateChangePhrases(hurt, state)).toEqual(["Grey cleared"]);
  });

  it("names ammunition fired by what is spent", () => {
    const fired: CharacterState = {
      ...state,
      spentAmmunition: [{ type: "arrow|phb", ref: { name: "Arrow", source: "PHB" }, count: 1 }],
    };
    expect(stateChangePhrases(state, fired)).toEqual(["Ammunition set to 1 spent"]);
    expect(stateChangePhrases(fired, state)).toEqual(["Ammunition cleared"]);
  });

  it("names the spell concentrated on and its level, starting and ending", () => {
    const hex: CharacterState = {
      ...state,
      concentration: { spell: { name: "Hex", source: "PHB" }, level: 3 },
    };
    expect(stateChangePhrases(state, hex)).toEqual(["Concentration set to Hex at level 3"]);
    expect(stateChangePhrases(hex, state)).toEqual(["Concentration cleared"]);
  });

  it("calls a homebrew spell concentrated on a homebrew spell, and a swap of two edited", () => {
    const held = (homebrewId: string): CharacterState => ({
      ...state,
      concentration: { spell: { homebrewId }, level: 2 },
    });
    expect(stateChangePhrases(state, held("hb-1"))).toEqual([
      "Concentration set to a homebrew spell at level 2",
    ]);
    expect(stateChangePhrases(held("hb-1"), held("hb-2"))).toEqual(["Concentration edited"]);
  });

  it("names a reduction to the hit point maximum, and whether a long rest clears it", () => {
    const reduced = (amount: number, clearsOnLongRest: boolean): CharacterState => ({
      ...state,
      hitPointMaximumReduction: { amount, clearsOnLongRest },
    });
    expect(stateChangePhrases(state, reduced(5, true))).toEqual([
      "Hit point maximum reduction set to 5 until a long rest",
    ]);
    expect(stateChangePhrases(reduced(5, true), reduced(8, false))).toEqual([
      "Hit point maximum reduction 5 until a long rest to 8 past a long rest",
    ]);
    expect(stateChangePhrases(reduced(5, false), reduced(5, true))).toEqual([
      "Hit point maximum reduction 5 past a long rest to 5 until a long rest",
    ]);
    expect(stateChangePhrases(reduced(5, true), state)).toEqual([
      "Hit point maximum reduction cleared",
    ]);
  });

  it("names a temporary modifier added and removed", () => {
    const cursed: CharacterState = {
      ...state,
      temporaryModifiers: [
        { name: "Curse", target: { kind: "armorClass" }, amount: -1, endsOn: null },
      ],
    };
    expect(stateChangePhrases(state, cursed)).toEqual(["Temporary modifier set to Curse -1"]);
    expect(stateChangePhrases(cursed, state)).toEqual(["Temporary modifier cleared"]);
  });

  it("names an effect starting and ending", () => {
    const raging: CharacterState = { ...state, activeEffects: [{ name: "Rage" }] };
    expect(stateChangePhrases(state, raging)).toEqual(["Rage set to active"]);
    expect(stateChangePhrases(raging, state)).toEqual(["Rage cleared"]);
  });

  it("names each of two effects of one name by its name, apart", () => {
    const race = { name: "Keen Senses", key: "trait|homebrew|r|Keen Senses" };
    const subrace = { name: "Keen Senses", key: "trait|homebrew|r|1|Keen Senses" };
    const one: CharacterState = { ...state, activeEffects: [race] };
    const both: CharacterState = { ...state, activeEffects: [race, subrace] };
    expect(stateChangePhrases(one, both)).toEqual(["Keen Senses set to active"]);
    expect(stateChangePhrases(both, state)).toEqual(["Keen Senses cleared", "Keen Senses cleared"]);
  });

  it("records inspiration gained and spent", () => {
    const inspired: CharacterState = { ...state, inspiration: true };
    expect(describeStateChange(state, inspired)).toBe("Inspiration set to held");
    expect(stateChangePhrases(inspired, state)).toEqual(["Inspiration cleared"]);
  });

  it("records a Bardic Inspiration die held and cleared", () => {
    const held: CharacterState = { ...state, bardicInspiration: 8 };
    expect(stateChangePhrases(state, held)).toEqual(["Bardic Inspiration set to d8"]);
    expect(stateChangePhrases(held, state)).toEqual(["Bardic Inspiration cleared"]);
  });

  it("records a Wild Shape form taken and reverted", () => {
    const shaped: CharacterState = { ...state, wildShape: { name: "Wolf", source: "MM" } };
    expect(stateChangePhrases(state, shaped)).toEqual(["Wild Shape set to Wolf"]);
    expect(stateChangePhrases(shaped, state)).toEqual(["Wild Shape cleared"]);
  });

  it("records a Wild Shape form's hit points apart from the form", () => {
    const wolf = (current: number) => ({
      name: "Wolf",
      source: "MM",
      hitPoints: { current, maximum: 11 },
    });
    expect(
      stateChangePhrases({ ...state, wildShape: wolf(11) }, { ...state, wildShape: wolf(4) }),
    ).toEqual(["Wild Shape hit points 11 to 4"]);
  });

  it("records a polymorph form taken and ended", () => {
    const shaped: CharacterState = { ...state, polymorph: { name: "Giant Ape", source: "MM" } };
    expect(stateChangePhrases(state, shaped)).toEqual(["Polymorph set to Giant Ape"]);
    expect(stateChangePhrases(shaped, state)).toEqual(["Polymorph cleared"]);
  });

  it("records a polymorph form's hit points apart from the form", () => {
    const ape = (current: number) => ({
      name: "Giant Ape",
      source: "MM",
      hitPoints: { current, maximum: 157 },
    });
    expect(
      stateChangePhrases({ ...state, polymorph: ape(157) }, { ...state, polymorph: ape(150) }),
    ).toEqual(["Polymorph hit points 157 to 150"]);
  });

  it("records a custom condition added and removed", () => {
    const marked: CharacterState = { ...state, customConditions: ["Marked"] };
    expect(describeStateChange(state, marked)).not.toBeNull();
    expect(describeStateChange(marked, state)).not.toBeNull();
    expect(stateChangePhrases(state, marked)).toEqual(["Conditions set to Marked"]);
  });
});
