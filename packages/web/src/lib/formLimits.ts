import type { SheetSpell } from "@dnd/catalog";
import type { CharacterDerived, CharacterState, EntryRef } from "@dnd/character";

type FormKind = "polymorph" | "wildShape";
type BeastSpells = CharacterDerived["beastSpells"];

const formAs = (kind: FormKind) => (kind === "polymorph" ? "while polymorphed" : "in beast form");

/**
 * Whether the Beast Spells of edition `beastSpells` reaches a spell of the casting class `caster`:
 * the 2014 feature covers druid spells alone, the 2024 feature any spell.
 */
export function beastSpellsCovers(beastSpells: BeastSpells, caster: EntryRef | undefined) {
  return (
    beastSpells === "one" ||
    (beastSpells === "classic" &&
      caster !== undefined &&
      "name" in caster &&
      caster.name === "Druid")
  );
}

/**
 * What a held form rules out, worded for the character `name` in the form `form`. Polymorph
 * replaces the character's features as well as its statistics; a 2014 Wild Shape keeps the
 * features. Neither form speaks, and neither casts unless a Wild Shape holds `beastSpells`.
 * Polymorph rules out any action that needs hands; a Wild Shape is limited to what the beast can
 * do, taken here as no hands at all, so a beast with them still locks those actions. Reading
 * hands off the stat block is the way out.
 */
export function formLimits(kind: FormKind, form: string, name: string, beastSpells: BeastSpells) {
  const polymorph = kind === "polymorph";
  const casts = !polymorph && beastSpells !== null;
  const as = formAs(kind);
  return {
    unavailable: polymorph ? "unavailable while polymorphed" : `unavailable as ${form}`,
    attacks: polymorph
      ? `Polymorph melds ${name}'s gear into the form. These return when the form ends.`
      : `${form} can't wield a weapon or cast${casts ? " what Beast Spells leaves out" : ""}. These return when ${name} reverts.`,
    cast: casts ? null : `Can't cast spells ${as}`,
    hands: `Can't use hands ${as}`,
    speech: `Can't speak ${as}`,
    features: polymorph ? `Polymorph replaces ${name}'s features` : null,
  };
}

type FormState = Pick<CharacterState, "polymorph" | "wildShape">;
type Components = Extract<SheetSpell, { resolved: true }>["components"];

/**
 * A spell as Beast Spells weighs it: its class `caster`, its `components`, and whether the
 * table's house rule waives material components (`waiveMaterials`).
 */
export type FormSpell = {
  caster: EntryRef | undefined;
  components?: Components;
  waiveMaterials: boolean;
};

/**
 * Why Beast Spells of `edition` leaves `spell` out, or null where it allows it. Past the class
 * `beastSpellsCovers` checks, the 2014 feature excludes any material component and the 2024
 * feature one with a cost or one the spell consumes; a waived material component excludes nothing.
 */
function beastSpellsExcludes(edition: NonNullable<BeastSpells>, spell: FormSpell) {
  if (!beastSpellsCovers(edition, spell.caster)) return "Beast Spells covers only druid spells";
  const m = spell.components?.m;
  if (spell.waiveMaterials || m === undefined || m === false) return null;
  if (edition === "classic") return "Beast Spells can't provide material components";
  return typeof m === "object" && (m.cost !== undefined || (m.consume ?? false) !== false)
    ? "Beast Spells can't provide a material component with a cost or one the spell consumes"
    : null;
}

/**
 * Why the form `state` holds rules out casting `spell`, or any spell where none is named: a
 * Polymorph before the Wild Shape under it, in either edition; null in the character's own form.
 * Beast Spells (`beastSpells`) lifts this for a Wild Shape, except for a spell its edition
 * leaves out.
 */
export function formCastLock(state: FormState, beastSpells: BeastSpells, spell?: FormSpell) {
  if (state.polymorph) return `Can't cast spells ${formAs("polymorph")}`;
  if (!state.wildShape) return null;
  if (!beastSpells) return `Can't cast spells ${formAs("wildShape")}`;
  return spell ? beastSpellsExcludes(beastSpells, spell) : null;
}

/** `formCastLock` as a sentence naming the form, for the note above the spells. */
export function formCastNote({ polymorph, wildShape }: FormState, beastSpells: BeastSpells) {
  if (polymorph) return `Can't cast spells or speak while polymorphed into ${polymorph.name}.`;
  if (wildShape && beastSpells) return `Beast Spells allows casting as ${wildShape.name}.`;
  if (wildShape) return `Can't cast spells as ${wildShape.name}.`;
  return null;
}
