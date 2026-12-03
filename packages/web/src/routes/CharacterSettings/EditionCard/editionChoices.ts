import {
  type CharacterDefinition,
  type EditionChoice,
  type EditionPick,
  editionPickKey,
} from "@dnd/character";
import {
  type BackgroundFeatOffers,
  heldFromBackground,
  withBackgroundFeat,
} from "../../../lib/backgroundFeats.ts";
import type { OfferedFeat } from "../../../lib/improvementFeats.ts";
import { searchHitKey } from "../../../lib/searchHitKey.ts";
import type { EditionDecisions } from "./useEditionChange.ts";

/**
 * `choices` without those that hang on `pick`'s row: a subclass or subrace chosen under the
 * class or race `pick` names, since a new choice for `pick` changes what they sit under.
 */
function withoutDependents(choices: ReadonlyMap<string, EditionChoice>, pick: EditionPick) {
  const child = pick.type === "class" ? "subclass" : pick.type === "race" ? "subrace" : undefined;
  return new Map(
    [...choices].filter(
      ([key]) => !(child && key.startsWith(`${child}|`) && key.endsWith(`|${pick.ref.name}`)),
    ),
  );
}

/**
 * `decisions` with `choice` made for `pick`, `undefined` taking it back. What hangs on the
 * pick's row goes: the subclass or subrace chosen under it, and for a race the subrace taken
 * for it, since those belong to the row they were chosen under.
 */
export function withChoice(
  decisions: EditionDecisions,
  pick: EditionPick,
  choice: EditionChoice | undefined,
): EditionDecisions {
  const choices = withoutDependents(decisions.choices, pick);
  const key = editionPickKey(pick);
  if (choice === undefined) choices.delete(key);
  else choices.set(key, choice);
  const { subrace, ...rest } = decisions;
  return { ...rest, choices, ...(pick.type !== "race" && subrace && { subrace }) };
}

/**
 * The feat the player `chosen` for the new background, where its `offers` still hold it, and
 * whether the player must still take one: where it offers a choice and the character keeps
 * none of the feats it held from a background once those it does not offer go.
 */
export function backgroundFeatState(
  moved: CharacterDefinition | undefined,
  offers: BackgroundFeatOffers | undefined,
  chosen: OfferedFeat | undefined,
) {
  const valid =
    chosen && offers?.options.some((each) => searchHitKey(each) === searchHitKey(chosen))
      ? chosen
      : undefined;
  const kept =
    offers && moved
      ? heldFromBackground(withBackgroundFeat(moved.feats, moved.background, offers))
      : [];
  return {
    chosen: valid,
    needed: !!offers && !offers.fixed && offers.options.length > 0 && !valid && kept.length === 0,
  };
}
