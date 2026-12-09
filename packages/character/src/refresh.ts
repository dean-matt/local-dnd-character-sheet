/**
 * What restoring a spent use of a held feature spends, read from its recorded `uses` mechanic,
 * and the state a restore leaves.
 */
import type { CharacterDerived } from "./characterDerived.ts";
import { resourceLabel, withClassResource } from "./classResources.ts";
import { mechanicsOfKind } from "./featureMechanics.ts";
import { type HoldsFeatures, heldFeatures } from "./heldFeatures.ts";
import { entryKey } from "./keys.ts";
import { sheetState } from "./rest.ts";
import { slotSpent } from "./spellCast.ts";
import { type CharacterState, featureUsesSpent, withFeatureUse } from "./state.ts";

type Refresh = CharacterDerived["refreshes"][number];
type PoolSpend = Extract<Refresh["spends"], { pool: string }>;
type SlotSpend = Extract<Refresh["spends"], { slot: number } | { pact: true }>;

type Sheet = Pick<
  CharacterDerived,
  "hitDice" | "spellSlots" | "pactSlots" | "classResources" | "limitedUses"
>;

/** Each held feature's refresh, in the order the features are held. */
export function refreshes(definition: HoldsFeatures): Refresh[] {
  return heldFeatures(definition).flatMap(({ entry, ref, usesKey }) => {
    const owner =
      "className" in entry.ref
        ? { name: entry.ref.className, source: entry.ref.classSource }
        : undefined;
    return mechanicsOfKind(entry, "uses").flatMap(({ refresh, part }) =>
      refresh && !part
        ? [{ feature: ref, usesKey, ...(owner && { class: owner }), spends: refresh }]
        : [],
    );
  });
}

const mainUses = (derived: Pick<CharacterDerived, "limitedUses">, name: string, source: string) =>
  derived.limitedUses.find(
    (uses) =>
      uses.part === undefined && uses.feature.name === name && uses.feature.source === source,
  );

/** The uses `refresh` restores: its own feature's by key, else the first of its name's. */
const restoredUses = (derived: Pick<CharacterDerived, "limitedUses">, refresh: Refresh) =>
  derived.limitedUses.find((uses) => uses.key === refresh.usesKey) ??
  mainUses(derived, refresh.feature.name, refresh.feature.source);

const POOL_PHRASES: Record<string, (count: number) => string> = {
  energy_die_number: (count) =>
    count === 1 ? "a Psionic Energy Die" : `${count} Psionic Energy Dice`,
  rages: () => "a use of Rage",
};

/** What `refresh` spends, in words: `5 sorcery points`, `a level 3+ spell slot`. */
export function refreshWords({ spends }: Pick<Refresh, "spends">): string {
  if ("pool" in spends) {
    return (
      POOL_PHRASES[spends.pool]?.(spends.count) ??
      `${spends.count} ${resourceLabel(spends.pool).toLowerCase()}`
    );
  }
  if ("feature" in spends) return `a use of ${spends.feature}`;
  if ("slot" in spends)
    return spends.slot === 1 ? "a spell slot" : `a level ${spends.slot}+ spell slot`;
  return "a pact slot";
}

type Spent = CharacterState | string;

function poolSpent(derived: Sheet, state: CharacterState, refresh: Refresh, spends: PoolSpend) {
  const index = derived.classResources.findIndex(
    (pool) =>
      pool.key === spends.pool &&
      (!refresh.class || entryKey(pool.class) === entryKey(refresh.class)),
  );
  const held = sheetState(derived, state).classResources[index];
  const left = held?.maximum == null ? null : held.maximum - held.expended;
  if (!held || (left !== null && left < spends.count)) {
    return `${resourceLabel(spends.pool)}: ${left ?? 0} left, ${spends.count} needed`;
  }
  return withClassResource(state, { ...held, expended: held.expended + spends.count });
}

function useSpent(derived: Sheet, state: CharacterState, refresh: Refresh, name: string): Spent {
  const other = mainUses(derived, name, refresh.feature.source);
  const used = other ? featureUsesSpent(state, other.key, other.count) : 0;
  return other && used < other.count
    ? withFeatureUse(state, other.key, used + 1)
    : `No use of ${name} left`;
}

function slotsSpent(derived: Sheet, state: CharacterState, spends: SlotSpend): Spent {
  const sheet = sheetState(derived, state);
  if ("pact" in spends) {
    const pact = sheet.pactSlots;
    return pact && pact.expended < pact.total
      ? slotSpent(derived, state, { via: "pact", level: pact.level, left: null })
      : "No pact slot left";
  }
  const slot = sheet.spellSlots.find(
    (each) => each.level >= spends.slot && each.expended < each.total,
  );
  return slot
    ? slotSpent(derived, state, { via: "slot", level: slot.level, left: null })
    : `No level ${spends.slot}+ slot left`;
}

/**
 * The state after `refresh` restores one spent use of its feature and spends what it names, the
 * lowest slot of the level it needs where it names a slot, or the reason it cannot: the feature
 * has no spent use, or the die, slot, point or use it spends is gone.
 */
export function refreshedState(
  derived: Sheet,
  state: CharacterState,
  refresh: Refresh,
): { state: CharacterState } | { refused: string } {
  const main = restoredUses(derived, refresh);
  const spent = main ? featureUsesSpent(state, main.key, main.count) : 0;
  if (!main || spent === 0) return { refused: "Nothing is expended" };
  const restored = withFeatureUse(sheetState(derived, state), main.key, spent - 1);
  const { spends } = refresh;
  const paid =
    "pool" in spends
      ? poolSpent(derived, restored, refresh, spends)
      : "feature" in spends
        ? useSpent(derived, restored, refresh, spends.feature)
        : slotsSpent(derived, restored, spends);
  return typeof paid === "string" ? { refused: paid } : { state: paid };
}
