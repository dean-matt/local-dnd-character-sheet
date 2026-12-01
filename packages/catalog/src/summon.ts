/**
 * A class-summoned creature's stat block, such as the Steel Defender's, scaled to the character
 * who summons it. Upstream writes what scales as text: `13 + PB` for an armor class, `+1 plus PB`
 * for a save, `{@damage 1d8 + PB}` for damage, `{@hitYourSpellAttack}` for an attack bonus, and
 * its hit points as a sentence. Each `PB` becomes the proficiency bonus, summed into the number
 * before it; the attack bonus becomes the summoner's, and the hit points the number given.
 */
import type { Entries } from "./entry.ts";
import { monsterEntries } from "./monster.ts";

type Json = Record<string, unknown>;

/** What the summoner brings: a null `attackBonus` leaves upstream's own words for it. */
export type SummonScale = {
  proficiencyBonus: number;
  attackBonus: number | null;
  hitPoints: number;
  hitDice?: string;
};

/** `(PB × 2)` reads as `PB × 2`, so the patterns below need no parentheses. */
const BRACKETED_PB = /\(\s*(PB(?:\s*×\s*\d+)?)\s*\)/g;
/**
 * A run of whole numbers joined by `+` or `plus`, ending in `PB` or a multiple of it, which the
 * number before it starts unless a die's size is: `1d8 + 2 + PB` keeps its die.
 */
const SUM_WITH_PB =
  /(?<![\dd])([+-]?)(\d+)((?:\s*(?:\+|plus)\s*\d+)*)\s*(?:\+|plus)\s*PB\b(?:\s*×\s*(\d+))?/g;
const BARE_PB = /\bPB\b(?:\s*×\s*(\d+))?/g;

function scaledText(text: string, { proficiencyBonus, attackBonus }: SummonScale): string {
  const pb = (times: string | undefined) => proficiencyBonus * (times ? Number(times) : 1);
  const summed = text
    .replace(BRACKETED_PB, "$1")
    .replace(SUM_WITH_PB, (_, sign: string, first: string, rest: string, times) => {
      const total =
        (sign === "-" ? -1 : 1) * Number(first) +
        [...rest.matchAll(/\d+/g)].reduce((sum, [n]) => sum + Number(n), 0) +
        pb(times);
      return sign && total >= 0 ? `+${total}` : `${total}`;
    });
  const bare = summed.replace(BARE_PB, (_, times) => `${pb(times)}`);
  return attackBonus === null
    ? bare
    : bare.replace(/\{@hitYourSpellAttack(?:\s[^}]*)?\}/g, `{@hit ${attackBonus}}`);
}

function scaled(value: unknown, scale: SummonScale): unknown {
  if (typeof value === "string") return scaledText(value, scale);
  if (Array.isArray(value)) return value.map((each) => scaled(each, scale));
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(Object.entries(value).map(([key, each]) => [key, scaled(each, scale)]));
}

export function summonEntries(json: Json, scale: SummonScale): Entries {
  const { hitPoints, hitDice } = scale;
  return monsterEntries({
    ...(scaled(json, scale) as Json),
    hp: { average: hitPoints, ...(hitDice && { formula: hitDice }) },
  });
}
