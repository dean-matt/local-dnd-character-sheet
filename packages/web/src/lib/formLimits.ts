import type { SheetSpell } from "@dnd/catalog";
import type { CharacterDerived, CharacterState } from "@dnd/character";

type FormKind = "polymorph" | "wildShape";

const formAs = (kind: FormKind) => (kind === "polymorph" ? "while polymorphed" : "in beast form");

/**
 * What a held form rules out, worded for the character `name` in the form `form`. Polymorph
 * replaces the character's features as well as its statistics; a 2014 Wild Shape keeps the
 * features. Neither form speaks or casts. Polymorph rules out any action that needs hands; a Wild
 * Shape is limited to what the beast can do, taken here as no hands at all, so a beast with them
 * still locks those actions. Reading hands off the stat block is the way out.
 */
export function formLimits(kind: FormKind, form: string, name: string) {
  const polymorph = kind === "polymorph";
  const as = formAs(kind);
  return {
    unavailable: polymorph ? "unavailable while polymorphed" : `unavailable as ${form}`,
    attacks: polymorph
      ? `Polymorph melds ${name}'s gear into the form. These return when the form ends.`
      : `${form} can't wield a weapon or cast. These return when ${name} reverts.`,
    cast: `Can't cast spells ${as}`,
    hands: `Can't use hands ${as}`,
    speech: `Can't speak ${as}`,
    features: polymorph ? `Polymorph replaces ${name}'s features` : null,
  };
}

type FormState = Pick<CharacterState, "polymorph" | "wildShape">;
type BeastSpells = CharacterDerived["beastSpells"];
type Components = Extract<SheetSpell, { resolved: true }>["components"];

const BEAST_SPELLS_EXCLUDES = {
  classic: "Beast Spells can't provide material components",
  one: "Beast Spells can't provide a material component with a cost or one the spell consumes",
} as const;

/**
 * Whether the Beast Spells of `edition` leaves out a spell needing material `components`. The
 * 2014 feature covers druid spells alone, which a multiclass caster's other spells are not told
 * apart from here; reading the spell's class is the way out.
 */
function beastSpellsExcludes(edition: NonNullable<BeastSpells>, components: Components) {
  const m = components?.m;
  if (m === undefined || m === false) return false;
  if (edition === "classic") return true;
  return typeof m === "object" && (m.cost !== undefined || (m.consume ?? false) !== false);
}

/**
 * Why the form `state` holds rules out casting `spell`, or any spell where none is named: a
 * Polymorph before the Wild Shape under it, in either edition; null in the character's own form.
 * Beast Spells (`beastSpells`) lifts this for a Wild Shape, except for a spell whose material
 * component its edition excludes.
 */
export function formCastLock(
  state: FormState,
  beastSpells: BeastSpells,
  spell?: { components?: Components },
) {
  if (state.polymorph) return `Can't cast spells ${formAs("polymorph")}`;
  if (!state.wildShape) return null;
  if (!beastSpells) return `Can't cast spells ${formAs("wildShape")}`;
  return spell && beastSpellsExcludes(beastSpells, spell.components)
    ? BEAST_SPELLS_EXCLUDES[beastSpells]
    : null;
}

/** `formCastLock` as a sentence naming the form, for the note above the spells. */
export function formCastNote({ polymorph, wildShape }: FormState, beastSpells: BeastSpells) {
  if (polymorph) return `Can't cast spells or speak while polymorphed into ${polymorph.name}.`;
  if (wildShape && beastSpells) return `Beast Spells allows casting as ${wildShape.name}.`;
  if (wildShape) return `Can't cast spells as ${wildShape.name}.`;
  return null;
}
