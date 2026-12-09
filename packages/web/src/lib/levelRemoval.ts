import { type CharacterDefinition, entryKey } from "@dnd/character";
import { type HeldHomebrew, lostGrantors, withoutLevelChoices } from "./levelChoices.ts";
import { isPrerequisiteField } from "./multiclassPrerequisites.ts";

/**
 * `definition` without its newest level and what that level brought: the choices
 * `withoutLevelChoices` reads as its own; the optional features picked for a feat or an option
 * the level took where no other copy of it stays; the spells picked for any of those; the
 * departures noted on that level's own fields; and every multiclass prerequisite note once one
 * class is left. A spell pick names a homebrew row by name, so one `homebrew.names` lacks,
 * still loading or deleted, keeps its picks.
 *
 * Any other pick made outside a level-up states no level and stays, as do the proficiencies
 * a class's multiclass entry granted, which record no grantor, and the experience total.
 * A definition of one level is returned as it is.
 *
 * A choice stored for a subclass the class no longer holds goes with a level that chose the
 * subclass, since a key names the subclass by a short name no level records. Reading the
 * subclass row's short name before removing is the way out.
 */
export function withoutNewestLevel(
  definition: CharacterDefinition,
  homebrew: HeldHomebrew = {},
): CharacterDefinition {
  const level = definition.levels.length;
  if (level < 2) return definition;
  const without = withoutLevelChoices(definition, level, homebrew);
  const lostOption = lostGrantors(definition, without, homebrew.names);
  const optionalFeatures = without.optionalFeatures.filter((pick) => !lostOption(pick.grantedBy));
  const orphaned = lostGrantors(definition, { ...without, optionalFeatures }, homebrew.names);
  const own = `levels.${level - 1}.`;
  const departures = definition.departures.filter(({ field }) => !field.startsWith(own));
  const classes = new Set(without.levels.map((each) => entryKey(each.class))).size;
  return {
    ...without,
    spells: without.spells.filter((spell) => !orphaned(spell.pickedFor)),
    optionalFeatures,
    departures:
      classes < 2 ? departures.filter(({ field }) => !isPrerequisiteField(field)) : departures,
  };
}

/**
 * `definition` without `level` and every level after it, each removed newest first as
 * `withoutNewestLevel` removes one, so a pick a later level made for an earlier one's grantor
 * goes before that grantor does. Level 1 stays: a character holds at least one level.
 */
export function withoutLevelsFrom(
  definition: CharacterDefinition,
  level: number,
  homebrew: HeldHomebrew = {},
): CharacterDefinition {
  let left = definition;
  while (left.levels.length >= Math.max(level, 2)) left = withoutNewestLevel(left, homebrew);
  return left;
}
