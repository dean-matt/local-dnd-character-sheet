import { type CharacterDerived, derivedValue } from "@dnd/character";

/**
 * The spell attack bonus of the class that casts `spell`, or of the character's first casting
 * class where no class does; null where the character casts no spells.
 */
export function summonAttackBonus(
  derived: CharacterDerived,
  origin: string | undefined,
): number | null {
  const casting =
    derived.spellcasting.find(({ class: held }) => "name" in held && held.name === origin) ??
    derived.spellcasting[0];
  return casting ? derivedValue(casting.attackBonus) : null;
}
