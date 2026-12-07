import { z } from "zod";

export const itemEffectSchema = z.strictObject({
  kind: z.enum(["heal", "tempHp"]),
  /** Dice notation, or a flat number as text, with no spaces. */
  amount: z.string().min(1),
});

/** What drinking an item does to the one who drinks it, as far as the sheet applies it. */
export type ItemEffect = z.infer<typeof itemEffectSchema>;

const HEAL_AMOUNT = /regains? [^{.]{0,40}\{@dice ([^}|]+)\}/i;
const TEMP_HP_AMOUNT = /gains? (\d+) (?:\{@variantrule )?temporary hit points/i;

/** The amount a row's printed text gives a drinker as `kind`, null where it names none. */
export function itemEffect(
  row: { entries?: unknown },
  kind: ItemEffect["kind"],
): ItemEffect | null {
  const text = JSON.stringify(row.entries ?? []);
  const amount = (kind === "heal" ? HEAL_AMOUNT : TEMP_HP_AMOUNT).exec(text)?.[1];
  return amount ? { kind, amount: amount.replaceAll(" ", "") } : null;
}

/** Every string in `value`, joined, with each `{@tag text|...}` reduced to its text. */
function plainText(value: unknown): string {
  if (typeof value === "string") return value.replace(/\{@\w+ ([^}|]*)[^}]*\}/g, "$1");
  if (Array.isArray(value)) return value.map(plainText).join(" ");
  if (value && typeof value === "object") return Object.values(value).map(plainText).join(" ");
  return "";
}

const DURATION =
  /\bfor (?:the next )?(?:1|one|10|ten|8|24|an?|2|3|4|6|12) (?:minute|hour|round)s?\b|\buntil (?:the next dawn|you (?:end|dismiss|take off|remove)|the end of your)/i;
const ON_USER = /\b(?:you|your|yourself|drinks?|consumes?|wearer)\b/i;
const BENEFIT =
  /\b(?:gain|gains|have|has|resistance|immune|immunity|advantage|bonus|speed|invisible|fly|flying|become|add|adds|ignore|sense|see|breathe|\+\d)\b/i;
const ON_OTHERS =
  /saving throw or|must succeed|can't be used again until|poisoned for|\bit takes\b|creature takes/i;

/**
 * Whether an item row prints an effect on its user that lasts: a sentence naming a duration,
 * the user and something gained, which does not force a saving throw on another creature or
 * only limit how soon the item can be used again. A keyword match over the row's own text, so
 * it misses an effect worded otherwise and flags a mention that grants nothing; the sheet
 * records the effect or marks it narrative either way. An item that casts a spell has its effect
 * through the spell, which is recorded as a spell's is.
 */
export function itemEffectOnUser(row: { entries?: unknown; attachedSpells?: unknown }): boolean {
  if (row.attachedSpells) return false;
  return plainText(row.entries)
    .split(/(?<=[.!?])\s+/)
    .some(
      (sentence) =>
        DURATION.test(sentence) &&
        ON_USER.test(sentence) &&
        BENEFIT.test(sentence) &&
        !ON_OTHERS.test(sentence),
    );
}
