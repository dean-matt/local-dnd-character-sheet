import {
  type CharacterDefinition,
  type ContentRef,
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
import { useHomebrewEffects } from "../../../hooks/useHomebrewEffects.ts";
import { useOfferedFeats } from "../../../hooks/useOfferedFeats.ts";
import {
  type Grantor,
  type IncreaseSource,
  increaseSource,
  resetIncreases,
} from "../../../lib/grantorIncreases.ts";
import type { OfferedFeat } from "../../../lib/improvementFeats.ts";
import { isComplete, readPicks } from "../../../lib/increasePicks.ts";
import { type FeatOffers, featOffers, heldFrom, type Origin } from "../../../lib/originFeats.ts";
import { rowGrants } from "../../../lib/rowGrants.ts";
import { spellGrantorsOf } from "../../../lib/spellGrantors.ts";
import { takenPlain } from "../../../lib/subraceItems.ts";
import { originFeatState } from "./editionChoices.ts";
import { withEditionGrants } from "./editionGrants.ts";
import { featureAsks, unmade, withFeatureDecisions } from "./featureAsks.ts";
import { featureMover, masteryLimit } from "./featureMover.ts";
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
  /** The feat taken where the new background, race or subrace offers a choice of them. */
  feats: Partial<Record<Origin, OfferedFeat>>;
  /** The choices made for the new rows' features, laid over those the definition holds. */
  featureChoices: CharacterDefinition["featureChoices"];
  /** The weapons chosen for a 2024 class's Weapon Mastery. */
  masteries: ContentRef[];
};

type Edition = CharacterDefinition["edition"];

export const otherEdition = (edition: Edition): Edition =>
  edition === "classic" ? "one" : "classic";

/**
 * `definition` under `edition`, its class features moved once both editions' class rows are
 * read. The rows the first pass names are the ones the second keeps, since a feature changes
 * no pick. The new rows are read with the `subrace` the player took, where one is.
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
          featureMover(definition, first.definition, before.owned, after.owned),
        )
      : first;
  return { picks, change, before, after, failed: counterparts.isError };
}

/**
 * The feats `origin`'s new row offers, `undefined` for a homebrew background, whose feat
 * stays, or until read; `chosen` where the row still offers it; and whether the player must
 * still take one: where it offers a choice and the character keeps none of them.
 */
function useOriginFeat(
  origin: Origin,
  edition: Edition,
  moved: CharacterDefinition | undefined,
  json: Record<string, unknown> | undefined,
  chosen: OfferedFeat | undefined,
) {
  const held = heldFrom(moved?.feats ?? [], origin);
  const offered = useOfferedFeats(
    edition,
    held.map(({ ref }) => ref),
  );
  const row = moved !== undefined && (origin === "race" || "name" in moved.background);
  const offers: FeatOffers | undefined =
    row && offered ? (json ? featOffers(json, offered) : { options: [], fixed: false }) : undefined;
  return {
    offers,
    ...originFeatState(moved, origin, offers, chosen),
    read: !row || offered !== undefined,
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
 * race requires, increases the new race or background leaves to place, the feat a new
 * background, race or subrace offers a choice of, each choice the new class and subclass
 * features ask for, and on a move to 2024 the weapons Weapon Mastery masters, no more than it
 * allows; `outstanding`
 * counts them. `planned` is the definition to save, `undefined` until every row it reads has
 * loaded.
 */
export function useEditionChange(
  definition: CharacterDefinition,
  { choices, placed, subrace, feats, featureChoices, masteries }: EditionDecisions,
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
  const background = useOriginFeat(
    "background",
    edition,
    moved,
    after.background,
    feats.background,
  );
  const race = useOriginFeat("race", edition, moved, after.race, feats.race);
  const asks = featureAsks(
    after.owned,
    moved?.houseRules,
    useHomebrewEffects(),
    moved?.proficiencies.savingThrows,
  );
  const chosenFeatures = withFeatureDecisions(moved?.featureChoices ?? [], featureChoices, asks);
  const limit = edition === "one" ? masteryLimit(after.owned) : 0;

  const subraces = after.subraces ?? [];
  const subraceNeeded =
    moved !== undefined && moved.subrace === undefined && after.read && !takenPlain(subraces);

  const spells = granted.lists && [
    ...new Map(
      granted.lists.flatMap((list) => list.spells.map((ref) => [refKey(ref), ref])),
    ).values(),
  ];
  const hits = names.data?.items;
  const read = before.read && after.read && hits && spells && background.read && race.read;
  const grantsOf = (rows: typeof before) =>
    rowGrants([rows.race, rows.background], rows.starting, rows.entered, hits ?? [], edition);
  const planned =
    moved && read
      ? {
          ...withEditionGrants(moved, {
            before: grantsOf(before),
            after: grantsOf(after),
            increases: increases.sources.flatMap(increases.increasesOf),
            spells,
            feats: { background, race },
          }),
          featureChoices: chosenFeatures,
          ...(edition === "one" && { weaponMasteries: masteries }),
        }
      : undefined;

  return {
    edition,
    picks,
    change,
    planned,
    ...increases,
    subraces: subraces.filter((item) => item.name !== ""),
    subraceNeeded,
    feats: { background, race },
    asks,
    featureChoices: chosenFeatures,
    masteryLimit: limit,
    outstanding:
      (change?.unresolved.length ?? 0) +
      increases.toPlace.length +
      Number(subraceNeeded) +
      Number(background.needed) +
      Number(race.needed) +
      // A pick past the limit, left by a class change in this dialog, waits on its removal.
      (read ? unmade(chosenFeatures, asks) + Math.abs(limit - masteries.length) : 0),
    failed: failed || before.failed || after.failed || names.isError || granted.failed,
  };
}
