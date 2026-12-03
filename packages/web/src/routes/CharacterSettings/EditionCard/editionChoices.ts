import type { CharacterDefinition, EditionChoice, EditionPick } from "@dnd/character";
import {
  type BackgroundFeatOffers,
  heldFromBackground,
  withBackgroundFeat,
} from "../../../lib/backgroundFeats.ts";
import type { OfferedFeat } from "../../../lib/improvementFeats.ts";
import { searchHitKey } from "../../../lib/searchHitKey.ts";

/**
 * `choices` without those that hang on `pick`'s row: a subclass or subrace chosen under the
 * class or race `pick` names, since a new choice for `pick` changes what they sit under.
 */
export function withoutDependents(choices: ReadonlyMap<string, EditionChoice>, pick: EditionPick) {
  const child = pick.type === "class" ? "subclass" : pick.type === "race" ? "subrace" : undefined;
  return new Map(
    [...choices].filter(
      ([key]) => !(child && key.startsWith(`${child}|`) && key.endsWith(`|${pick.ref.name}`)),
    ),
  );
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
