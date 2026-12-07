import { itemActivation } from "./itemActivations.ts";
import type { ContentRef } from "./refs.ts";
import { ongoingEffectOf } from "./spellOngoingEffects.ts";

/** A running effect as the state holds it: named, and started by a spell cast on the character or an item used on them. */
export type CastEffect = { name: string } & ({ spell: ContentRef } | { item: ContentRef });

/** The recorded effect a running `cast` is, and the spell or item that started it; undefined where none is recorded. */
export function castEffectOf(cast: CastEffect) {
  if ("spell" in cast) {
    const effect = ongoingEffectOf(cast.spell, cast.name);
    return effect && { effect, grantor: cast.spell };
  }
  const effect = itemActivation(cast.item);
  return effect?.name === cast.name ? { effect, grantor: cast.item } : undefined;
}
