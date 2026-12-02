import { monsterHitPoints, spellSummonHitPoints } from "@dnd/catalog";
import type { ContentRef } from "@dnd/character";
import { useMonsterRow } from "../../../../../hooks/useMonsterRow.ts";

/**
 * A catalog monster's hit points at the spell `level` that summons it, or as printed where no
 * spell does. `value` is null until the row loads, which `loaded` says, or where the stat block
 * prints no single figure.
 */
export function useStatBlockHitPoints(creature: ContentRef | undefined, level: number | undefined) {
  const row = useMonsterRow(creature ?? null);
  if (!row.data) return { value: null, loaded: false };
  const json = row.data.json;
  const value = level === undefined ? monsterHitPoints(json) : spellSummonHitPoints(json, level);
  return { value, loaded: true };
}
