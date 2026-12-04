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
