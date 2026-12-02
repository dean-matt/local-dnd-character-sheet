import type { CharacterState } from "@dnd/character";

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

/**
 * Why the form `state` holds rules out casting, a Polymorph before the Wild Shape under it, in
 * either edition; null in the character's own form. A druid's Beast Spells lifts this for Wild
 * Shape at level 18, which this does not read: checking the held feature is the way out.
 */
export function formCastLock(state: Pick<CharacterState, "polymorph" | "wildShape">) {
  if (state.polymorph) return `Can't cast spells ${formAs("polymorph")}`;
  if (state.wildShape) return `Can't cast spells ${formAs("wildShape")}`;
  return null;
}

/** `formCastLock` as a sentence naming the form, for the note above the spells. */
export function formCastNote({
  polymorph,
  wildShape,
}: Pick<CharacterState, "polymorph" | "wildShape">) {
  if (polymorph) return `Can't cast spells or speak while polymorphed into ${polymorph.name}.`;
  if (wildShape) return `Can't cast spells as ${wildShape.name}.`;
  return null;
}
