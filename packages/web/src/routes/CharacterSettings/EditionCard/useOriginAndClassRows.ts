import { type CharacterDefinition, classLevels, entryKey } from "@dnd/character";
import { type UseQueryResult, useQueries } from "@tanstack/react-query";
import { classQuery } from "../../../hooks/classQuery.ts";
import { useBackgrounds } from "../../../hooks/useBackgrounds.ts";
import { useRaceRows } from "../../../hooks/useRaceRows.ts";
import { catalogClass } from "../../../lib/catalogClass.ts";
import { gone, settled } from "../../../lib/settledQuery.ts";

/**
 * The rows `definition`'s grants are read from, in its own edition: its race or subrace, its
 * background, its starting class and each later class, every one as `json`, `undefined` for a
 * homebrew row or one the catalog does not hold. `subraces` are those its race offers. Nothing
 * is fetched while `definition` is absent. `read` is set once each has loaded or is gone.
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
  ];
  return {
    race: race.json,
    raceName: race.name,
    subraces: race.subraces.data?.items,
    background: backgrounds.data?.items.find(
      (row) => row.name === catalogBackground?.name && row.source === catalogBackground.source,
    )?.json,
    classes: classes.flatMap((query) => (query.data ? [query.data.json] : [])),
    starting: jsonsOf(true),
    entered: jsonsOf(false),
    read: definition !== undefined && queries.every(settled),
    failed: queries.some((query) => query.isError && !gone(query)),
  };
}
