/** What held features add to a spell's damage or healing roll, read from their `spellDamage` mechanics. */
import type { CharacterDerived } from "./characterDerived.ts";
import { FEATURE_MECHANICS } from "./featureMechanicRecords.ts";
import { featureMechanicsKey, mechanicsOfKind } from "./featureMechanics.ts";
import { type HoldsFeatures, heldFeatures } from "./heldFeatures.ts";
import { entryKey, refKey } from "./keys.ts";
import type { Ability, ContentRef, EntryRef } from "./refs.ts";

type SpellFilter = CharacterDerived["spellModifiers"][number]["spells"];

const CHOSEN_SPELL = new Map(
  FEATURE_MECHANICS.flatMap((entry) =>
    mechanicsOfKind(entry, "spellDamage")
      .filter((mechanic) => mechanic.chosenSpell)
      .map((mechanic) => [featureMechanicsKey(entry), mechanic.spells ?? {}] as const),
  ),
);

/**
 * The spells an option has the player choose one of each time it is taken, as `Agonizing
 * Blast` (XPHB) does a Warlock cantrip; `undefined` where it takes no such choice.
 */
export const optionSpellChoice = (ref: EntryRef): SpellFilter | undefined =>
  "homebrewId" in ref ? undefined : CHOSEN_SPELL.get(refKey(ref));

/** The spells the takings of option `ref` improve. */
function chosenSpells(definition: HoldsFeatures, ref: ContentRef): ContentRef[] {
  return definition.optionalFeatures.flatMap((pick) =>
    pick.spell && entryKey(pick.ref) === entryKey(ref) ? [pick.spell] : [],
  );
}

export function featureSpellModifiers(
  definition: HoldsFeatures,
  modifier: (ability: Ability) => number,
): CharacterDerived["spellModifiers"] {
  return heldFeatures(definition).flatMap((held) =>
    mechanicsOfKind(held.entry, "spellDamage").flatMap((mechanic) => {
      const { bonus, atLeastOne } = mechanic;
      const flat = typeof bonus === "string" ? modifier(bonus) : (bonus ?? 0);
      const spells = mechanic.spells ?? {};
      const modifierOn = (filter: SpellFilter) => ({
        source: held.ref.name,
        on: mechanic.on,
        bonus: atLeastOne ? Math.max(1, flat) : flat,
        plusSlotLevel: mechanic.plusSlotLevel === true,
        dice: mechanic.dice ?? null,
        spells: filter,
        offer: mechanic.option ?? null,
      });
      // A spell filter matches by name, so a character knowing the chosen cantrip in both
      // editions gets the bonus on both; a source term on the filter would tell them apart.
      return mechanic.chosenSpell
        ? chosenSpells(definition, held.ref).map((spell) =>
            modifierOn({ ...spells, spell: spell.name }),
          )
        : [modifierOn(spells)];
    }),
  );
}
