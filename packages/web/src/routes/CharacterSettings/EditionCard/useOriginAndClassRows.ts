import { type CharacterDefinition, classLevels, entryKey } from "@dnd/character";
import { type UseQueryResult, useQueries } from "@tanstack/react-query";
import { classGrantsQuery } from "../../../hooks/classGrantsQuery.ts";
import { classQuery } from "../../../hooks/classQuery.ts";
import { subclassesQuery } from "../../../hooks/subclassesQuery.ts";
import { subclassGrantsQuery } from "../../../hooks/subclassGrantsQuery.ts";
import { useBackgrounds } from "../../../hooks/useBackgrounds.ts";
import { useRaceRows } from "../../../hooks/useRaceRows.ts";
import { catalogClass } from "../../../lib/catalogClass.ts";
import { gone, settled } from "../../../lib/settledQuery.ts";
import { catalogSubclassRow } from "../../../lib/subclassItems.ts";
import type { OwnedFeatures } from "./featureMover.ts";

/**
 * The rows `definition`'s grants are read from, in its own edition: its race or subrace, its
 * background, its starting class and each later class, every one as `json`, `undefined` for a
 * homebrew row or one the catalog does not hold. `subraces` are those its race offers, and
 * `owned` what each catalog class and subclass grants by the character's level in the class.
 * Nothing is fetched while `definition` is absent. `read` is set once each has loaded or is gone.
 */
export function useOriginAndClassRows(definition: CharacterDefinition | undefined) {
  const edition = definition?.edition ?? "one";
  const race = useRaceRows(definition?.race, definition?.subrace, edition);
  const background = definition?.background;
  const catalogBackground = background && "name" in background ? background : undefined;
  const backgrounds = useBackgrounds(edition, catalogBackground !== undefined);
  const groups = definition ? classLevels(definition) : [];
  const classes = useQueries({
    queries: groups.map((group) => classQuery(catalogClass(group.class))),
  });
  const grants = useQueries({
    queries: groups.map((group) => classGrantsQuery(catalogClass(group.class), group.level)),
  });
  const subclassLists = useQueries({
    queries: groups.map((group) =>
      subclassesQuery(group.subclass && catalogClass(group.class), edition),
    ),
  });
  const subclassRows = groups.map((group, index) =>
    catalogSubclassRow(subclassLists[index]?.data?.items, group.subclass),
  );
  const subclassGrants = useQueries({
    queries: groups.map((group, index) => {
      const row = subclassRows[index];
      return subclassGrantsQuery(
        catalogClass(group.class),
        row && { name: row.name, source: row.source },
        group.level,
      );
    }),
  });
  const owned = groups.flatMap((group, index): OwnedFeatures[] => {
    const cls = catalogClass(group.class);
    const own = grants[index]?.data;
    if (!cls || !own) return [];
    const owner = { className: cls.name, classSource: cls.source };
    const row = subclassRows[index];
    const sub = subclassGrants[index]?.data;
    return [
      { owner, row: cls, grants: own },
      ...(row && sub
        ? [
            {
              owner: { ...owner, subclass: { shortName: row.shortName, source: row.source } },
              row: { name: row.name, source: row.source },
              grants: sub,
            },
          ]
        : []),
    ];
  });
  const startingKey = definition?.levels[0] && entryKey(definition.levels[0].class);
  const jsonsOf = (starting: boolean) =>
    groups.flatMap((group, index) => {
      const json = classes[index]?.data?.json;
      return json && (entryKey(group.class) === startingKey) === starting ? [json] : [];
    });
  const queries: UseQueryResult[] = [
    race.raceRow,
    race.subraces,
    race.homebrew,
    backgrounds,
    ...classes,
    ...grants,
    ...subclassLists,
    ...subclassGrants,
  ];
  return {
    race: race.json,
    raceName: race.name,
    subraces: race.subraces.data?.items,
    background: backgrounds.data?.items.find(
      (row) => row.name === catalogBackground?.name && row.source === catalogBackground.source,
    )?.json,
    owned,
    starting: jsonsOf(true),
    entered: jsonsOf(false),
    read: definition !== undefined && queries.every(settled),
    failed: queries.some((query) => query.isError && !gone(query)),
  };
}
