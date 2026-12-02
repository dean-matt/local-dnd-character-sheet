/**
 * What a held form rules out, worded for the character `name` in the form `form`. Polymorph
 * replaces the character's features as well as its statistics; a 2014 Wild Shape keeps the
 * features. Neither form speaks, casts or uses hands.
 */
export function formLimits(kind: "polymorph" | "wildShape", form: string, name: string) {
  const polymorph = kind === "polymorph";
  const as = polymorph ? "while polymorphed" : "in beast form";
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
