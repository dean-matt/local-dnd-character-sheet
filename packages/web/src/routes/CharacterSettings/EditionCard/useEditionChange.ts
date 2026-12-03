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
import { useOfferedFeats } from "../../../hooks/useOfferedFeats.ts";
import {
  type BackgroundFeatOffers,
  backgroundFeatOffers,
  heldFromBackground,
} from "../../../lib/backgroundFeats.ts";
import {
  type Grantor,
  type IncreaseSource,
  increaseSource,
  resetIncreases,
} from "../../../lib/grantorIncreases.ts";
import type { OfferedFeat } from "../../../lib/improvementFeats.ts";
import { isComplete, readPicks } from "../../../lib/increasePicks.ts";
import { rowGrants } from "../../../lib/rowGrants.ts";
import { spellGrantorsOf } from "../../../lib/spellGrantors.ts";
import { takenPlain } from "../../../lib/subraceItems.ts";
import { backgroundFeatState } from "./editionChoices.ts";
import { withEditionGrants } from "./editionGrants.ts";
import { featureMover, givesWeaponMastery } from "./featureMover.ts";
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
  /** The feat taken where the new background offers a choice of them. */
  backgroundFeat?: OfferedFeat;
};

type Edition = CharacterDefinition["edition"];

export const otherEdition = (edition: Edition): Edition =>
  edition === "classic" ? "one" : "classic";

/**
 * `definition` under `edition`, its class features moved once both editions' class rows are
 * read, and the new rows, read with the `subrace` the player took where one is. The rows the first pass names are the ones the second keeps, since a feature changes
 * no pick.
 */
function useMoved(
  definition: CharacterDefinition,
  edition: Edition,
  choices: ReadonlyMap<string, EditionChoice>,
  subrace: EntryRef | undefined,
) {
  const picks = useMemo(() => editionPicks(definition), [definition]);
  const counterparts = useCounterparts(edition, picks);
  const first = useMemo(
    () => counterparts.data && changeEdition(definition, edition, counterparts.data, choices),
    [definition, edition, counterparts.data, choices],
  );
  const before = useOriginAndClassRows(definition);
  const after = useOriginAndClassRows(
    first && (subrace ? { ...first.definition, subrace } : first.definition),
  );
  const change =
    first && counterparts.data && before.read && after.read
      ? changeEdition(
          definition,
          edition,
          counterparts.data,
          choices,
          featureMover(definition, first.definition, before.classes, after.classes),
        )
      : first;
  return { picks, change, before, after, failed: counterparts.isError };
}

/**
 * The feats the new background offers, `undefined` for a homebrew background or until read;
 * `chosen` where the new background still offers it; and whether the player must still take
 * one: where it offers a choice and the character keeps none of them.
 */
function useNewBackgroundFeat(
  edition: Edition,
  moved: CharacterDefinition | undefined,
  json: Record<string, unknown> | undefined,
  chosen: OfferedFeat | undefined,
) {
  const held = heldFromBackground(moved?.feats ?? []);
  const offered = useOfferedFeats(
    edition,
    held.map(({ ref }) => ref),
  );
  const catalog = moved !== undefined && "name" in moved.background;
  const offers: BackgroundFeatOffers | undefined =
    catalog && offered
      ? json
        ? backgroundFeatOffers(json, offered)
        : { options: [], fixed: false }
      : undefined;
  return {
    offers,
    ...backgroundFeatState(moved, offers, chosen),
    read: !catalog || offered !== undefined,
  };
}

/** The new race's and background's increase sources, and those that wait on the player to place. */
function originIncreases(
  moved: CharacterDefinition | undefined,
  race: Record<string, unknown> | undefined,
  background: Record<string, unknown> | undefined,
  placed: EditionDecisions["placed"],
) {
  const sources: IncreaseSource[] = moved
    ? [
        increaseSource("race", displayName(moved.race), race, houseRule(moved, "customOrigin")),
        increaseSource("background", displayName(moved.background), background),
      ]
    : [];
  const increasesOf = (source: IncreaseSource) =>
    source.alternatives.length === 1 ? resetIncreases(source) : (placed[source.grantedBy] ?? []);
  const toPlace = sources.filter(
    (source) =>
      source.alternatives.length > 1 &&
      !isComplete(source.alternatives, readPicks(source.alternatives, increasesOf(source))),
  );
  return { sources, increasesOf, toPlace };
}

/**
 * `definition` moved to the other edition under the player's `decisions`, and what still
 * needs the player before it can be saved: each pick with no counterpart, a subrace the new
 * race requires, increases the new race or background leaves to place, and the feat a new
 * background offers a choice of; `outstanding` counts them. `planned` is the definition to
 * save, `undefined` until every row it reads has loaded. `rechoose` names the class features
 * to choose again on the sheet.
 */
export function useEditionChange(
  definition: CharacterDefinition,
  { choices, placed, subrace, backgroundFeat }: EditionDecisions,
) {
  const edition = otherEdition(definition.edition);
  const { picks, change, before, after, failed } = useMoved(definition, edition, choices, subrace);
  const moved = change && (subrace ? { ...change.definition, subrace } : change.definition);
  const names = useCatalogSearch({
    edition,
    type: "skill,language",
    query: "",
    listAll: true,
    limit: 200,
  });
  const granted = useGrantedSpells(moved ? spellGrantorsOf(moved) : []);
  const increases = originIncreases(moved, after.race, after.background, placed);
  const feat = useNewBackgroundFeat(edition, moved, after.background, backgroundFeat);

  const subraces = after.subraces ?? [];
  const subraceNeeded =
    moved !== undefined && moved.subrace === undefined && after.read && !takenPlain(subraces);

  const spells = granted.lists && [
    ...new Map(
      granted.lists.flatMap((list) => list.spells.map((ref) => [refKey(ref), ref])),
    ).values(),
  ];
  const hits = names.data?.items;
  const read = before.read && after.read && hits && spells && feat.read;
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
          increases: increases.sources.flatMap(increases.increasesOf),
          spells,
          offers: feat.offers,
          backgroundFeat: feat.chosen,
          raceGrantsFeat: after.race !== undefined && "feats" in after.race,
        })
      : undefined;
  const mastery = edition === "one" && givesWeaponMastery(after.classes);

  return {
    edition,
    picks,
    change,
    planned,
    ...increases,
    subraces: subraces.filter((item) => item.name !== ""),
    subraceNeeded,
    offers: feat.offers,
    featNeeded: feat.needed,
    backgroundFeat: feat.chosen,
    outstanding:
      (change?.unresolved.length ?? 0) +
      increases.toPlace.length +
      Number(subraceNeeded) +
      Number(feat.needed),
    rechoose: [...(change?.rechoose ?? []), ...(mastery ? ["Weapon Mastery"] : [])],
    failed: failed || before.failed || after.failed || names.isError || granted.failed,
  };
}
