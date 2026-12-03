import {
  type CharacterDefinition,
  type EditionChoice,
  type EditionPick,
  editionPickKey,
} from "@dnd/character";
import type { OfferedFeat } from "../../../lib/improvementFeats.ts";
import {
  type FeatOffers,
  heldFrom,
  type Origin,
  type OriginGrantor,
  withOriginFeat,
} from "../../../lib/originFeats.ts";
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
 * The row granting `origin`'s feat in `definition`, as a feat's `grantedBy` names it: the
 * background, or the subrace where a catalog one is held, since its row holds its race's, else
 * the race.
 */
export function originGrantor(
  definition: CharacterDefinition,
  origin: Origin,
): OriginGrantor | undefined {
  const { background, race, subrace } = definition;
  if (origin === "background") return background && { kind: "background", ref: background };
  return subrace && "name" in subrace && "name" in race
    ? { kind: "subrace", ref: subrace, race }
    : { kind: "race", ref: race };
}

/**
 * The feat the player `chosen` for `origin`'s new row, where its `offers` still hold it, and
 * whether the player must still take one: where it offers a choice and the character keeps
 * none of the feats it held from that origin once those the row does not offer go.
 */
export function originFeatState(
  moved: CharacterDefinition | undefined,
  origin: Origin,
  offers: FeatOffers | undefined,
  chosen: OfferedFeat | undefined,
) {
  const valid =
    chosen && offers?.options.some((each) => searchHitKey(each) === searchHitKey(chosen))
      ? chosen
      : undefined;
  const grantor = moved && originGrantor(moved, origin);
  const kept =
    offers && moved ? heldFrom(withOriginFeat(moved.feats, origin, grantor, offers), origin) : [];
  return {
    grantor,
    chosen: valid,
    needed:
      !!offers &&
      grantor !== undefined &&
      !offers.fixed &&
      offers.options.length > 0 &&
      !valid &&
      kept.length === 0,
  };
}
