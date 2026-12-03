import type { ContentRef, Summon } from "@dnd/character";
import type { SummonSpell } from "../../../lib/summonForms.ts";

/** A new summoned creature, at full hit points, named only where the name typed is its own. */
export function summonOf(
  creature: ContentRef,
  typedName: string,
  cast: { spell: SummonSpell; level: number | undefined } | undefined,
  maximum: number,
): Summon {
  const name = typedName.trim();
  return {
    id: crypto.randomUUID(),
    creature,
    ...(name && name !== creature.name && { name }),
    ...(cast && {
      spell: {
        ref: { name: cast.spell.name, source: cast.spell.source },
        level: cast.level ?? cast.spell.level,
      },
    }),
    hitPoints: { current: maximum, maximum },
  };
}

/** The whole number of hit points typed, or null where it is none of 1 or more. */
export function typedMaximum(text: string): number | null {
  const value = Number(text);
  return text.trim() !== "" && Number.isInteger(value) && value >= 1 ? value : null;
}
