import { ABILITY_LABEL, type CharacterDefinition, displayName } from "@dnd/character";
import { signed } from "../../../components/blocks/signed.ts";

/** One kind of thing an edition change takes away from or gives a character, by name. */
export type EditionDifference = { label: string; removed: string[]; added: string[] };

/** Each name a character holds, by kind, as the sheet prints it. */
function held(definition: CharacterDefinition): Record<string, string[]> {
  const { proficiencies, abilityIncreases, spells, feats } = definition;
  return {
    "Saving throws": proficiencies.savingThrows.map((ability) => ABILITY_LABEL[ability]),
    Skills: proficiencies.skills.map((skill) => displayName(skill.ref)),
    Languages: proficiencies.languages.map((language) => displayName(language)),
    Tools: proficiencies.tools.map((tool) => tool.name),
    Weapons: proficiencies.weapons,
    Armor: proficiencies.armor,
    "Ability increases": abilityIncreases.map(
      (increase) => `${signed(increase.amount)} ${ABILITY_LABEL[increase.ability]}`,
    ),
    Feats: feats.map((feat) => displayName(feat.ref)),
    "Granted spells": spells.flatMap((spell) => (spell.granted ? [displayName(spell.ref)] : [])),
  };
}

/** The names in `from` that `to` does not hold, a name held twice counted twice. */
function without(from: readonly string[], to: readonly string[]): string[] {
  const left = to.map((name) => name.toLowerCase());
  return from.filter((name) => {
    const at = left.indexOf(name.toLowerCase());
    if (at === -1) return true;
    left.splice(at, 1);
    return false;
  });
}

/**
 * What changes between `before` and `after` by name, so a row that only moves to its other
 * edition's printing reads as unchanged. A kind with nothing removed or added is left out.
 */
export function editionDifferences(
  before: CharacterDefinition,
  after: CharacterDefinition,
): EditionDifference[] {
  const was = held(before);
  const now = held(after);
  return Object.keys(was).flatMap((label) => {
    const removed = without(was[label] ?? [], now[label] ?? []);
    const added = without(now[label] ?? [], was[label] ?? []);
    return removed.length + added.length > 0 ? [{ label, removed, added }] : [];
  });
}
