/** What held features add to a spell's damage or healing roll, read from their `spellDamage` mechanics. */
import type { CharacterDerived } from "./characterDerived.ts";
import { mechanicsOfKind } from "./featureMechanics.ts";
import { type HoldsFeatures, heldFeatures } from "./heldFeatures.ts";
import type { Ability } from "./refs.ts";

export function featureSpellModifiers(
  definition: HoldsFeatures,
  modifier: (ability: Ability) => number,
): CharacterDerived["spellModifiers"] {
  return heldFeatures(definition).flatMap((held) =>
    mechanicsOfKind(held.entry, "spellDamage").map((mechanic) => {
      const { bonus, atLeastOne } = mechanic;
      const flat = typeof bonus === "string" ? modifier(bonus) : (bonus ?? 0);
      return {
        source: held.ref.name,
        on: mechanic.on,
        bonus: atLeastOne ? Math.max(1, flat) : flat,
        plusSlotLevel: mechanic.plusSlotLevel === true,
        dice: mechanic.dice ?? null,
        spells: mechanic.spells ?? {},
        offer: mechanic.option ?? null,
      };
    }),
  );
}
