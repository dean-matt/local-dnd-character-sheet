import type { SheetSpell } from "@dnd/catalog";
import {
  type CharacterDerived,
  derivedValue,
  displayName,
  entryKey,
  type HomebrewNames,
} from "@dnd/character";
import { rowPickedFor } from "./spellGrantors.ts";

type Caster = CharacterDerived["spellcasting"][number];

/**
 * The casting class a spell belongs to: the class its `origin` names. A class pick with no
 * origin, such as one made at creation, goes to the first class that casts. A granted spell
 * with no origin, such as a race's, and a spell picked for a race, subrace, background,
 * feat or optional feature belong to none. A pick for a class feature is the class's own.
 */
export function spellCaster(
  spell: Pick<SheetSpell, "origin" | "granted" | "pickedFor">,
  casters: readonly Caster[],
): Caster | undefined {
  const { origin } = spell;
  if (origin) return casters.find((caster) => entryKey(caster.class) === entryKey(origin));
  return spell.granted || rowPickedFor(spell) ? undefined : casters[0];
}

export type PreparedTally = { name: string; prepared: number; limit: number };

/**
 * Each class that prepares, with how many leveled spells it has prepared against how many
 * it may. A granted spell is always prepared and counts against no limit, and neither does
 * one a class feature grants, whose place in `spells` is in `featureGranted`.
 */
export function preparedTallies(
  spells: readonly SheetSpell[],
  casters: readonly Caster[],
  names: HomebrewNames,
  featureGranted: ReadonlySet<number>,
): PreparedTally[] {
  return casters.flatMap((caster) => {
    if (!caster.preparedSpells) return [];
    const prepared = spells.filter(
      (spell, index) =>
        spell.resolved &&
        spell.level > 0 &&
        spell.prepared &&
        !spell.granted &&
        !featureGranted.has(index) &&
        spellCaster(spell, casters) === caster,
    ).length;
    return [
      {
        name: displayName(caster.class, names),
        prepared,
        limit: derivedValue(caster.preparedSpells),
      },
    ];
  });
}

/** The casting class the spell names, else the first one; undefined for a character with none. */
export function castingClass(derived: CharacterDerived, spell: SheetSpell) {
  const key = spell.origin && entryKey(spell.origin);
  return (
    derived.spellcasting.find((each) => entryKey(each.class) === key) ?? derived.spellcasting[0]
  );
}

/** The spell with the class it is cast from as its origin, so a class-filtered bonus reaches a spell that names none. */
export function withCastingOrigin<T extends SheetSpell>(derived: CharacterDerived, spell: T) {
  const held = castingClass(derived, spell)?.class;
  const origin = spell.origin ?? (held && "source" in held ? held : undefined);
  return { ...spell, origin };
}

/**
 * The resolved spells the character can cast as it stands: a cantrip, a prepared spell, one
 * granted or picked for a row, which is always prepared, and every spell of a class that knows
 * its spells rather than preparing them. A spell an item or a grantor casts and the definition
 * does not list is no spell of the character's own, so it is left out.
 */
export function readySpells(spells: readonly SheetSpell[], casters: readonly Caster[]) {
  return spells.filter(
    (spell): spell is Extract<SheetSpell, { resolved: true }> =>
      spell.resolved &&
      !spell.fromItem &&
      !spell.fromGrantor &&
      (spell.level === 0 ||
        spell.prepared ||
        !!spell.granted ||
        !!rowPickedFor(spell) ||
        !spellCaster(spell, casters)?.preparedSpells),
  );
}
