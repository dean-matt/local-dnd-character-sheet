/**
 * What drinking a consumable does to the character who drinks it, keyed `(name, source)`.
 * An item the sheet applies has its amount read from the catalog; a `narrative` one is
 * applied by hand, because it grants no hit points the sheet could add or lasts as a state.
 */
type ConsumableEffect = "heal" | "tempHp" | "narrative";

const key = (name: string, source: string) => `${name}|${source}`;

const POTIONS = ["DMG", "XDMG"] as const;

const RECORDED: Record<ConsumableEffect, readonly (readonly [string, string])[]> = {
  heal: POTIONS.flatMap((source) =>
    [
      "Potion of Healing",
      "Potion of Greater Healing",
      "Potion of Superior Healing",
      "Potion of Supreme Healing",
    ].map((name) => [name, source] as const),
  ),
  tempHp: POTIONS.map((source) => ["Potion of Heroism", source] as const),
  narrative: [
    ...POTIONS.map((source) => ["Potion of Vitality", source] as const),
    ["Potion of Giant Size", "SKT"],
  ],
};

const EFFECTS = new Map(
  (Object.keys(RECORDED) as ConsumableEffect[]).flatMap((effect) =>
    RECORDED[effect].map(([name, source]) => [key(name, source), effect] as const),
  ),
);

/** The recorded effect of `item`, or undefined where nothing records one. */
export function consumableEffect(item: {
  name: string;
  source?: string;
}): ConsumableEffect | undefined {
  return item.source === undefined ? undefined : EFFECTS.get(key(item.name, item.source));
}

/** The most `notation` can total, such as `2d4+2` at 10; undefined where any term is not dice or a flat number, subtraction included. */
export function maximumRoll(notation: string): number | undefined {
  const terms = notation.replaceAll(" ", "").split("+");
  let total = 0;
  for (const term of terms) {
    const match = /^(\d+)(?:d(\d+))?$/.exec(term);
    if (!match) return undefined;
    total += Number(match[1]) * Number(match[2] ?? 1);
  }
  return total;
}
