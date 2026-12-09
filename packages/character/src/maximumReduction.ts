import { type Breakdown, breakdown } from "@dnd/rules";
import { type CharacterDerived, characterDerivedSchema } from "./characterDerived.ts";
import type { CharacterDefinition } from "./definition.ts";
import type { Derived, TermReference } from "./derivedField.ts";
import { mechanicsOfKind } from "./featureMechanics.ts";
import { type HoldsFeatures, heldFeatures } from "./heldFeatures.ts";
import { derivedValue } from "./resolve.ts";
import { type CharacterState, type HitPointMaximumReduction, REDUCTION_LABEL } from "./state.ts";

const overrideSchema = characterDerivedSchema.shape.hitPointMaximum.shape.computed;

type Maximum = Pick<CharacterDerived, "hitPointMaximum">;
type Sheet = Pick<CharacterDerived, "hitPointMaximum" | "hitPointMaximumKeptBy">;
type Overrides = Pick<CharacterDefinition, "overrides">;

/** The held feature that keeps the hit point maximum from being reduced, or null where none does. */
export function maximumKeeper(definition: HoldsFeatures): string | null {
  const keeper = heldFeatures(definition).find(({ entry }) =>
    mechanicsOfKind(entry, "defense").some(({ keepsMaximum }) => keepsMaximum),
  );
  return keeper?.ref.name ?? null;
}

/** `reduction`, or none where a held feature keeps the maximum from being reduced. */
export const reductionOn = (
  sheet: Pick<CharacterDerived, "hitPointMaximumKeptBy">,
  reduction: HitPointMaximumReduction | null,
) => (sheet.hitPointMaximumKeptBy === null ? reduction : null);

/** What `reduction` takes from `unreduced`, leaving at least 1: a reduction to 0 kills, which the sheet leaves to the player. */
const taken = (unreduced: number, reduction: HitPointMaximumReduction | null) =>
  Math.max(0, Math.min(reduction?.amount ?? 0, unreduced - 1));

/** `maximum` with a term for what `reduction` takes from it, or as given where it takes nothing. */
export function reducedMaximum(
  maximum: Breakdown<TermReference>,
  reduction: HitPointMaximumReduction | null,
): Breakdown<TermReference> {
  const amount = taken(maximum.total, reduction);
  return amount === 0
    ? maximum
    : breakdown([...maximum.terms, { label: REDUCTION_LABEL, value: -amount }]);
}

/** The folded hit point maximum with `reduction` taken from its override too, where one is held. */
export function reducedOverride(
  field: CharacterDerived["hitPointMaximum"],
  reduction: HitPointMaximumReduction | null,
): CharacterDerived["hitPointMaximum"] {
  const { manual } = field;
  return manual === null ? field : { ...field, manual: manual - taken(manual, reduction) };
}

/**
 * The hit point maximum before any reduction: the computed total and terms less the reduction's
 * term, and the override the definition holds, read from the definition rather than the derived
 * block so it stays current while the derived block reloads after an edit. An override the
 * derived schema refuses, which the derived block drops, reads as none.
 */
export function maximumBeforeReduction(definition: Overrides, derived: Maximum): Derived<number> {
  const { computed, terms = [] } = derived.hitPointMaximum;
  const typed = overrideSchema.safeParse(definition.overrides.hitPointMaximum);
  return {
    computed: computed - (terms.find((term) => term.label === REDUCTION_LABEL)?.value ?? 0),
    manual: typed.success ? typed.data : null,
    terms: terms.filter((term) => term.label !== REDUCTION_LABEL),
  };
}

/**
 * The hit point maximum the sheet would show with `reduction` held in place of the derived
 * block's: the maximum before any reduction where a held feature keeps it from being reduced.
 */
export function hitPointMaximumUnder(
  definition: Overrides,
  derived: Sheet,
  reduction: HitPointMaximumReduction | null,
): number {
  const unreduced = derivedValue(maximumBeforeReduction(definition, derived));
  return unreduced - taken(unreduced, reductionOn(derived, reduction));
}

/**
 * The state holding `reduction`, or none where it is null, with current hit points above the
 * maximum it leaves lowered to that maximum. Clearing a reduction restores no hit points.
 */
export function maximumReducedState(
  definition: Overrides,
  derived: Sheet,
  state: CharacterState,
  reduction: HitPointMaximumReduction | null,
): CharacterState {
  const before = hitPointMaximumUnder(definition, derived, state.hitPointMaximumReduction);
  const maximum = hitPointMaximumUnder(definition, derived, reduction);
  const current = state.hitPoints.current ?? before;
  return {
    ...state,
    hitPointMaximumReduction: reduction,
    hitPoints: current > maximum ? { ...state.hitPoints, current: maximum } : state.hitPoints,
  };
}
