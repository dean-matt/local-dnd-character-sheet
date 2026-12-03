import {
  type CharacterDefinition,
  changeEdition,
  displayName,
  type EditionChoice,
  type EntryRef,
  editionPicks,
  houseRule,
  refKey,
} from "@dnd/character";
import { useMemo } from "react";
import { useCatalogSearch } from "../../../hooks/useCatalogSearch.ts";
import { useCounterparts } from "../../../hooks/useCounterparts.ts";
import { useGrantedSpells } from "../../../hooks/useGrantedSpells.ts";
import {
  type Grantor,
  type IncreaseSource,
  increaseSource,
  resetIncreases,
} from "../../../lib/grantorIncreases.ts";
import { isComplete, readPicks } from "../../../lib/increasePicks.ts";
import { rowGrants } from "../../../lib/rowGrants.ts";
import { spellGrantorsOf } from "../../../lib/spellGrantors.ts";
import { takenPlain } from "../../../lib/subraceItems.ts";
import { withEditionGrants } from "./editionGrants.ts";
import { useOriginAndClassRows } from "./useOriginAndClassRows.ts";

type Increase = CharacterDefinition["abilityIncreases"][number];

/** What the player decided in the dialog. */
export type EditionDecisions = {
  /** What replaces or removes each pick with no counterpart, by `editionPickKey`. */
  choices: ReadonlyMap<string, EditionChoice>;
  /** The increases placed for a race or background that offers a choice of them. */
  placed: Partial<Record<Grantor, Increase[]>>;
  /** The subrace taken where the new race requires one the character lacks. */
  subrace?: EntryRef;
};

type Edition = CharacterDefinition["edition"];

export const otherEdition = (edition: Edition): Edition =>
  edition === "classic" ? "one" : "classic";

/**
 * `definition` moved to the other edition under the player's `decisions`, and what still
 * needs the player before it can be saved: each pick with no counterpart, a subrace the new
 * race requires, and increases the new race or background leaves to place. `planned` is the
 * definition to save, `undefined` until every row it reads has loaded.
 */
export function useEditionChange(
  definition: CharacterDefinition,
  { choices, placed, subrace }: EditionDecisions,
) {
  const edition = otherEdition(definition.edition);
  const picks = useMemo(() => editionPicks(definition), [definition]);
  const counterparts = useCounterparts(edition, picks);
  const change = useMemo(
    () => counterparts.data && changeEdition(definition, edition, counterparts.data, choices),
    [definition, edition, counterparts.data, choices],
  );
  const moved = change && (subrace ? { ...change.definition, subrace } : change.definition);
  const before = useOriginAndClassRows(definition);
  const after = useOriginAndClassRows(moved);
  const names = useCatalogSearch({
    edition,
    type: "skill,language",
    query: "",
    listAll: true,
    limit: 200,
  });
  const grantors = moved ? spellGrantorsOf(moved) : [];
  const granted = useGrantedSpells(grantors);

  const sources: IncreaseSource[] = moved
    ? [
        increaseSource(
          "race",
          displayName(moved.race),
          after.race,
          houseRule(moved, "customOrigin"),
        ),
        increaseSource("background", displayName(moved.background), after.background),
      ]
    : [];
  const increasesOf = (source: IncreaseSource) =>
    source.alternatives.length === 1 ? resetIncreases(source) : (placed[source.grantedBy] ?? []);
  const toPlace = sources.filter(
    (source) =>
      source.alternatives.length > 1 &&
      !isComplete(source.alternatives, readPicks(source.alternatives, increasesOf(source))),
  );

  const subraces = after.subraces ?? [];
  const subraceNeeded =
    moved !== undefined && moved.subrace === undefined && after.read && !takenPlain(subraces);

  const spells = granted.lists && [
    ...new Map(
      granted.lists.flatMap((list) => list.spells.map((ref) => [refKey(ref), ref])),
    ).values(),
  ];
  const hits = names.data?.items;
  const read = before.read && after.read && hits !== undefined && spells !== undefined;
  const planned =
    moved && read
      ? withEditionGrants(moved, {
          before: rowGrants(
            [before.race, before.background],
            before.starting,
            before.entered,
            hits,
            edition,
          ),
          after: rowGrants(
            [after.race, after.background],
            after.starting,
            after.entered,
            hits,
            edition,
          ),
          increases: sources.flatMap(increasesOf),
          spells,
        })
      : undefined;

  return {
    edition,
    picks,
    change,
    planned,
    sources,
    increasesOf,
    toPlace,
    subraces: subraces.filter((item) => item.name !== ""),
    subraceNeeded,
    failed:
      counterparts.isError || before.failed || after.failed || names.isError || granted.failed,
  };
}
