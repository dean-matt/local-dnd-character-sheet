import {
  type CharacterDefinition,
  type ClassResourceCell,
  classLevels,
  entryKey,
} from "@dnd/character";
import { getClassResources } from "./classes.ts";
import { asHomebrewIdRef, type HomebrewDb, listHomebrewClassResources } from "./homebrew.ts";

/**
 * Per class, the resource columns its table and its catalog subclass's table print at the
 * character's level in it, or the homebrew class's resources that have a value at that
 * level. A level with no value, or a maximum of 0, prints no cell, never the level before's.
 */
export function classResources(
  dataDir: string,
  homebrewDb: HomebrewDb,
  definition: CharacterDefinition,
): Map<string, ClassResourceCell[]> {
  const cells = new Map<string, ClassResourceCell[]>();
  for (const group of classLevels(definition)) {
    const ref = group.class;
    const cited = asHomebrewIdRef(homebrewDb, ref, definition.edition);
    if ("homebrewId" in cited) {
      cells.set(
        entryKey(ref),
        listHomebrewClassResources(homebrewDb, cited.homebrewId).flatMap(
          ({ name, maximums, resets }) => {
            const maximum = maximums[group.level - 1];
            if (!maximum) return [];
            const rest = resets === "short-rest" ? "short" : resets === "long-rest" ? "long" : null;
            return [{ key: name, value: String(maximum), homebrew: { resets: rest } }];
          },
        ),
      );
      continue;
    }
    const subclass =
      group.subclass && !("homebrewId" in group.subclass) ? group.subclass : undefined;
    const rows = getClassResources(dataDir, cited.name, cited.source, group.level, subclass);
    cells.set(
      entryKey(ref),
      rows.map((row) => ({ key: row.resource_key, value: row.value })),
    );
  }
  return cells;
}
