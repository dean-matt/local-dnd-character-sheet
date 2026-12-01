/** The creature each held feature grants, read from its recorded `companion` mechanic. */
import { summonHitPoints } from "@dnd/rules";
import type { CharacterDerived } from "./characterDerived.ts";
import type { TermReference } from "./derivedField.ts";
import { mechanicsOfKind } from "./featureMechanics.ts";
import { type HoldsFeatures, heldFeatures } from "./heldFeatures.ts";
import type { Ability } from "./refs.ts";

type Companion = CharacterDerived["companions"][number];

/** What a companion reads off the sheet: an ability's modifier, and a class's spell attack bonus. */
export type CompanionSheet = {
  modifier: (ability: Ability) => number;
  attackBonus: (className: string) => Companion["attackBonus"] | undefined;
};

export function featureCompanions(definition: HoldsFeatures, sheet: CompanionSheet): Companion[] {
  return heldFeatures(definition).flatMap(({ entry, levels }) => {
    const [mechanic] = mechanicsOfKind(entry, "companion");
    if (!mechanic || !("creatures" in mechanic) || !("className" in entry.ref)) return [];
    return [
      {
        feature: entry.ref,
        attackBonus: sheet.attackBonus(entry.ref.className) ?? null,
        creatures: mechanic.creatures.map(({ ref, base, perLevel, ability, die, armorClass }) => {
          const { total, terms } = summonHitPoints<TermReference>(
            base,
            perLevel,
            levels,
            ability && { ability, modifier: sheet.modifier(ability) },
          );
          return {
            ref,
            hitPoints: { computed: total, manual: null, terms },
            ...(die && { hitDice: `${levels}d${die}` }),
            ...(armorClass && levels >= armorClass.level && { armorClassBonus: armorClass.bonus }),
          };
        }),
      },
    ];
  });
}

/** The beast each held feature lets the player pick, read from a `companion` mechanic's `beast`. */
export function featureBeastCompanions(
  definition: HoldsFeatures,
): CharacterDerived["beastCompanions"] {
  return heldFeatures(definition).flatMap(({ entry, levels }) => {
    const [mechanic] = mechanicsOfKind(entry, "companion");
    if (!mechanic || !("beast" in mechanic) || !("className" in entry.ref)) return [];
    const { maxCr, maxSize, perLevel } = mechanic.beast;
    const { total, terms } = summonHitPoints<TermReference>(0, perLevel, levels);
    return [
      {
        feature: entry.ref,
        maxCr,
        maxSize,
        minimumHitPoints: { computed: total, manual: null, terms },
      },
    ];
  });
}
