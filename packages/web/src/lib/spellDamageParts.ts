import type { SheetSpell } from "@dnd/catalog";
import { spellBeams } from "@dnd/character";

/**
 * A spell's damage as the parts the sheet prints: `dice`, its types and its beams at
 * `characterLevel`. The die and the type share a part only where the spell deals one type:
 * the die is the first roll the text prints, so beside two types it would claim both.
 */
export function spellDamageParts(
  spell: Pick<Extract<SheetSpell, { resolved: true }>, "damageTypes" | "level" | "beamTiers">,
  dice: string | undefined,
  characterLevel: number,
): string[] {
  const { damageTypes: types = [] } = spell;
  const beams = spellBeams(spell, characterLevel);
  const damage =
    dice && types.length === 1
      ? [`${dice} ${types[0]}`]
      : [dice, types.length > 0 ? types.join(", ") : undefined];
  return [...damage, beams && `${beams} beams`].filter((part): part is string => !!part);
}
