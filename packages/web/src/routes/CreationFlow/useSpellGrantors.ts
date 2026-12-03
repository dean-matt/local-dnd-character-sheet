import type { CharacterDefinition } from "@dnd/character";
import { useWatch } from "react-hook-form";
import type { SpellGrantorRef } from "../../hooks/useGrantedSpells.ts";
import { spellGrantorsOf } from "../../lib/spellGrantors.ts";

const WATCHED = [
  "levels",
  "race",
  "subrace",
  "background",
  "feats",
  "optionalFeatures",
  "spellBlocks",
] as const satisfies readonly (keyof CharacterDefinition)[];

/** `spellGrantorsOf` the draft, read as it changes. */
export function useSpellGrantors(): SpellGrantorRef[] {
  const [levels = [], race, subrace, background, feats, optionalFeatures, spellBlocks = []] =
    useWatch<CharacterDefinition, typeof WATCHED>({ name: WATCHED });
  return spellGrantorsOf({
    levels,
    race,
    subrace,
    background,
    feats: feats ?? [],
    optionalFeatures: optionalFeatures ?? [],
    spellBlocks,
  });
}
