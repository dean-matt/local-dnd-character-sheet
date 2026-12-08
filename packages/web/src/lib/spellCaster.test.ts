import type { SheetSpell } from "@dnd/catalog";
import type { CharacterDerived } from "@dnd/character";
import { describe, expect, it } from "vitest";
import { derivedRecord } from "../test/records.ts";
import { readySpells } from "./spellCaster.ts";

type Caster = CharacterDerived["spellcasting"][number];

const wizardClass = { name: "Wizard", source: "XPHB" };
const sorcererClass = { name: "Sorcerer", source: "PHB" };
const [warlock] = derivedRecord().spellcasting;
if (!warlock) throw new Error("derivedRecord casts no spells");
const { preparedSpells: _, ...knows } = warlock;
const wizard: Caster = {
  ...knows,
  class: wizardClass,
  preparedSpells: { computed: 2, manual: null, terms: [] },
};
const sorcerer: Caster = { ...knows, class: sorcererClass };

const spell = (name: string, fields: Partial<SheetSpell> = {}) =>
  ({
    resolved: true,
    name,
    source: "PHB",
    level: 1,
    prepared: false,
    school: "V",
    concentration: false,
    ritual: false,
    ...fields,
  }) as SheetSpell;

const names = (spells: readonly SheetSpell[], casters: readonly Caster[] = [wizard]) =>
  readySpells(spells, casters).map(({ name }) => name);

describe("readySpells", () => {
  it("keeps a cantrip and a prepared spell, and leaves out an unprepared one of a class that prepares", () => {
    expect(
      names([
        spell("Fire Bolt", { level: 0 }),
        spell("Shield", { prepared: true }),
        spell("Sleep"),
      ]),
    ).toEqual(["Fire Bolt", "Shield"]);
  });

  it("keeps a granted spell with no grantor, which is always prepared", () => {
    expect(names([spell("Misty Step", { granted: true })])).toEqual(["Misty Step"]);
  });

  it("keeps a spell picked for a row, and leaves out an unprepared class-feature pick", () => {
    const feat = { kind: "feat", ref: { name: "Fey Touched", source: "TCE" } };
    const feature = { kind: "classFeature", ref: { name: "Signature Spells", source: "PHB" } };
    expect(
      names([spell("Hex", { pickedFor: feat }), spell("Sleep", { pickedFor: feature })]),
    ).toEqual(["Hex"]);
  });

  it("keeps every spell of a class that knows its spells rather than preparing them", () => {
    expect(names([spell("Chromatic Orb")], [sorcerer])).toEqual(["Chromatic Orb"]);
  });

  it("splits a multiclass by the class each spell is learned through", () => {
    const spells = [
      spell("Sleep", { origin: wizardClass }),
      spell("Chromatic Orb", { origin: sorcererClass }),
    ];
    expect(names(spells, [wizard, sorcerer])).toEqual(["Chromatic Orb"]);
  });

  it("leaves out an unresolved spell and one an item or a grantor casts", () => {
    expect(
      names([
        { resolved: false, name: "Gone", source: "PHB" } as SheetSpell,
        spell("Fly", { prepared: true, fromItem: "Winged Boots" }),
        spell("Misty Step", { granted: true, fromGrantor: "Fey" }),
      ]),
    ).toEqual([]);
  });
});
