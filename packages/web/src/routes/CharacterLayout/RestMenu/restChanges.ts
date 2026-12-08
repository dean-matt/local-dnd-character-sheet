import {
  type CharacterFeatures,
  type CharacterInventory,
  type CharacterSpells,
  type ItemRegains,
  type LimitedUses,
  rechargesOnLongRest,
} from "@dnd/catalog";
import {
  type CharacterDefinition,
  type CharacterDerived,
  type CharacterState,
  classResourceKey,
  derivedValue,
  displayName,
  featureUsesSpent,
  type HitDie,
  type HitDieSpendTerms,
  hitDieSpentState,
  hitPointMaximumUnder,
  houseRule,
  itemActivation,
  itemChargesSpent,
  itemUsesKey,
  type RestLength,
  type RollRecord,
  resourceLabel,
  restedState,
  sheetState,
} from "@dnd/character";
import { rollDice } from "@dnd/dice";
import { levelLabel, ORDINAL } from "../../../lib/spellLevel.ts";
import { diceRange, typedResult, typedRoll } from "../../../lib/typedRoll.ts";

/** Why the long rest is unavailable to a character at 0 hit points. */
export const LONG_REST_REFUSAL =
  "A character needs at least 1 hit point to benefit from a long rest.";

/** `key` tells rows apart where two resources share a name. */
export type RestChange = { key: string; label: string; before: string; after: string };

type Slot = NonNullable<CharacterState["pactSlots"]>;

const left = (slot: Slot) => `${slot.total - slot.expended}/${slot.total}`;

/** A feature's limited uses, with the name a rest's list shows it by. */
export type FeatureUse = LimitedUses & { name: string };

/** The spells a grantor or an item limits to a number of casts, keyed by the key their casts are counted under. */
function spellUses({ spells }: CharacterSpells): FeatureUse[] {
  return spells.flatMap((spell) => [
    ...(spell.uses ? [{ name: spell.name, ...spell.uses }] : []),
    ...(spell.itemCasts ?? []).flatMap(({ item, spend }) =>
      spend.kind === "uses"
        ? [
            {
              name: `${item}, ${spell.name}`,
              key: spend.key,
              count: spend.count,
              reset: spend.reset,
            },
          ]
        : [],
    ),
  ]);
}

/** The items whose activation a number of uses limits, once per item. */
function activationUses(inventory: CharacterInventory): FeatureUse[] {
  return inventory.items.flatMap((item) => {
    if (!item.resolved || !item.source) return [];
    const ref = { name: item.name, source: item.source };
    const uses = itemActivation(ref)?.uses;
    return uses ? [{ name: item.name, key: itemUsesKey(ref), ...uses }] : [];
  });
}

/**
 * Each feature with limited uses, each spell a grantor lets the character cast a limited number
 * of times, each spell an item casts a limited number of times and each item whose activation
 * is limited, once per key.
 */
export function featureUses(
  features: CharacterFeatures,
  spells: CharacterSpells,
  inventory: CharacterInventory = { items: [] },
): FeatureUse[] {
  const byKey = new Map<string, FeatureUse>();
  for (const use of [...spellUses(spells), ...activationUses(inventory)]) byKey.set(use.key, use);
  for (const feature of features.groups.flatMap((group) => group.features)) {
    if (!feature.resolved) continue;
    for (const uses of [feature.uses, ...(feature.otherUses ?? [])]) {
      if (uses) byKey.set(uses.key, { name: feature.name, ...uses });
    }
  }
  return [...byKey.values()];
}

/** An item with charges that a long rest restores, as the inventory lists it. */
export type ChargedItem = { id: string; name: string; max: number; regains: ItemRegains };

/** Each resolved item whose entry has an `id` and whose printed recharge a long rest applies. */
export function chargedItems(inventory: CharacterInventory): ChargedItem[] {
  return inventory.items.flatMap((item) =>
    item.resolved && item.id && item.charges && rechargesOnLongRest(item.charges.recharge)
      ? [{ id: item.id, name: item.name, max: item.charges.max, regains: item.charges.regains }]
      : [],
  );
}

/** A charged item with the charges its recharge returned and the roll it logs, where the recharge is a roll. */
export type RolledRecharge = ChargedItem & { regained: number; roll?: RollRecord };

/** What the item's recharge returns, rolling it where it prints a roll. A roll that does not parse returns every charge. */
export function rechargeOf(item: ChargedItem): RolledRecharge {
  const { regains } = item;
  if (regains.kind === "fixed") return { ...item, regained: regains.count };
  if (regains.kind === "roll") {
    try {
      const rolled = rollDice(regains.notation);
      return {
        ...item,
        regained: Math.max(0, rolled.total),
        roll: {
          type: "dice",
          label: `${item.name} recharge`,
          origin: item.name,
          notation: rolled.notation,
          total: rolled.total,
          dice: rolled.dice,
          modifier: rolled.modifier,
          critical: rolled.critical,
        },
      };
    } catch {
      return { ...item, regained: item.max };
    }
  }
  return { ...item, regained: item.max };
}

/** The dice a player types for an item whose recharge prints a roll, or undefined where it prints none. */
export function rechargeDice({ regains }: ChargedItem): { min: number; max: number } | undefined {
  if (regains.kind !== "roll") return undefined;
  try {
    return diceRange(regains.notation);
  } catch {
    return undefined;
  }
}

/**
 * What the item's recharge returns where the player typed the dice's total in place of a roll,
 * or none until a valid total is typed. A recharge that prints no roll is as `rechargeOf` has it.
 */
export function enteredRecharge(item: ChargedItem, text: string): RolledRecharge {
  const range = rechargeDice(item);
  if (item.regains.kind !== "roll" || !range) return rechargeOf(item);
  const dice = typedResult(text, range.min, range.max);
  return {
    ...item,
    regained: dice === undefined ? 0 : Math.max(0, typedRoll(item.regains.notation, dice).total),
  };
}

function usesLeft(state: CharacterState, feature: FeatureUse): string {
  return `${feature.count - featureUsesSpent(state, feature.key, feature.count)}/${feature.count}`;
}

/**
 * Each field a rest changes, before and after, in the order the sheet reads them. Both states
 * are measured against the sheet by `sheetState`, so their pools and slots line up one to one;
 * a null current reads as the maximum under each state's own reduction. A field the rest leaves
 * alone is omitted.
 */
function restChanges(
  definition: CharacterDefinition,
  derived: CharacterDerived,
  before: CharacterState,
  after: CharacterState,
  features: readonly FeatureUse[],
  recharges: readonly RolledRecharge[],
): RestChange[] {
  const hitPoints = ({ hitPoints, hitPointMaximumReduction }: CharacterState) => {
    const maximum = hitPointMaximumUnder(definition, derived, hitPointMaximumReduction);
    return `${hitPoints.current ?? maximum}/${maximum}`;
  };
  const rows: RestChange[] = [
    { key: "hitPoints", label: "Hit points", before: hitPoints(before), after: hitPoints(after) },
    {
      key: "temporary",
      label: "Temporary hit points",
      before: String(before.hitPoints.temporary),
      after: String(after.hitPoints.temporary),
    },
    ...before.hitDice.map((pool, index) => ({
      key: `d${pool.die}`,
      label: `d${pool.die} Hit Dice`,
      before: `${pool.remaining}/${pool.total}`,
      after: `${after.hitDice[index]?.remaining}/${pool.total}`,
    })),
    ...before.spellSlots.map((slot, index) => ({
      key: `slot${slot.level}`,
      label: `${levelLabel(slot.level)} slots`,
      before: left(slot),
      after: left(after.spellSlots[index] ?? slot),
    })),
    ...(before.pactSlots && after.pactSlots
      ? [
          {
            key: "pact",
            label: `Pact Magic ${ORDINAL[before.pactSlots.level]} Level slots`,
            before: left(before.pactSlots),
            after: left(after.pactSlots),
          },
        ]
      : []),
    ...before.classResources.flatMap((pool, index) =>
      pool.maximum === null
        ? []
        : [
            {
              key: `pool:${classResourceKey(pool)}`,
              label: before.classResources.some((other) => other !== pool && other.key === pool.key)
                ? `${resourceLabel(pool.key)} (${displayName(pool.class)})`
                : resourceLabel(pool.key),
              before: `${pool.maximum - pool.expended}/${pool.maximum}`,
              after: `${pool.maximum - (after.classResources[index]?.expended ?? pool.expended)}/${pool.maximum}`,
            },
          ],
    ),
    ...before.resources.map((resource, index) => ({
      key: `resource${index}`,
      label: resource.name,
      before: `${resource.current}/${resource.maximum}`,
      after: `${after.resources[index]?.current}/${resource.maximum}`,
    })),
    ...features.map((feature) => ({
      key: `feature:${feature.key}`,
      label: feature.name,
      before: usesLeft(before, feature),
      after: usesLeft(after, feature),
    })),
    ...recharges.map((item) => ({
      key: `item:${item.id}`,
      label: `${item.name} charges`,
      before: `${item.max - itemChargesSpent(before, item.id, item.max)}/${item.max}`,
      after: `${item.max - itemChargesSpent(after, item.id, item.max)}/${item.max}`,
    })),
    {
      key: "exhaustion",
      label: "Exhaustion",
      before: String(before.exhaustion),
      after: String(after.exhaustion),
    },
  ];
  return rows.filter((row) => row.before !== row.after);
}

type HitDieSpend = HitDieSpendTerms & { die: HitDie; face: number };

/**
 * A tentative spend in the Short rest dialog: the face it rolled and the roll it logs once the
 * rest is taken, which a face typed in place of a roll has none of.
 */
export type DialogSpend = HitDieSpend & { roll?: RollRecord };

/** A spend `spentState` applied, with what it healed and the Constitution modifier it added. */
export type AppliedSpend<Spend extends HitDieSpend> = Spend & {
  amount: number;
  regained: number;
  modifier: number;
  added: number;
};

/**
 * The state after `spends`, each by `hitDieSpentState` in order, written nowhere, and the
 * spends it applied. A spend the state no longer allows, such as one from a pool since
 * emptied, is left out, and each `amount` is measured against the state it was applied to.
 */
export function spentState<Spend extends HitDieSpend>(
  definition: CharacterDefinition,
  derived: CharacterDerived,
  state: CharacterState,
  spends: readonly Spend[],
): { state: CharacterState; applied: AppliedSpend<Spend>[] } {
  const maximum = derivedValue(derived.hitPointMaximum);
  const applied: AppliedSpend<Spend>[] = [];
  let held = state;
  for (const spend of spends) {
    const result = hitDieSpentState(definition, derived, held, spend.die, spend.face, spend);
    if (!result) continue;
    const amount =
      (result.state.hitPoints.current ?? maximum) - (held.hitPoints.current ?? maximum);
    applied.push({
      ...spend,
      amount,
      regained: result.regained,
      modifier: result.modifier,
      added: result.added,
    });
    held = result.state;
  }
  return { state: held, applied };
}

/** Whether the dialog's hit dice are spent after the rest, as a long rest under slow natural healing has them. */
function spendsAfterRest(definition: CharacterDefinition, length: RestLength): boolean {
  return length === "long" && houseRule(definition, "slowNaturalHealing");
}

/** Whether the rest's dialog offers hit dice to spend. */
export function offersHitDice(definition: CharacterDefinition, length: RestLength): boolean {
  return length === "short" || spendsAfterRest(definition, length);
}

/**
 * The state the dialog's hit dice are spent from: the state itself before a short rest, and
 * the rested state where `spendsAfterRest`, so a die the rest returns can be spent in it.
 */
export function spendBase(
  definition: CharacterDefinition,
  derived: CharacterDerived,
  state: CharacterState,
  features: readonly FeatureUse[],
  length: RestLength,
  picked?: HitDie[],
  recharges: readonly RolledRecharge[] = [],
): CharacterState {
  return spendsAfterRest(definition, length)
    ? restedState(definition, derived, state, length, picked, features, recharges)
    : state;
}

/**
 * The state a rest leaves and what it changes on the sheet, so the menu's summary and the
 * dialog's list describe the one rest the dialog writes. The hit dice in `spends` are spent
 * before the rest, or after it where `spendsAfterRest`; the list and the write agree on which. Each of
 * `features` whose reset the rest meets has its uses restored, and a long rest returns each of
 * `recharges` its charges.
 */
export function restPreview(
  definition: CharacterDefinition,
  derived: CharacterDerived,
  state: CharacterState,
  features: readonly FeatureUse[],
  length: RestLength,
  picked?: HitDie[],
  spends: readonly HitDieSpend[] = [],
  recharges: readonly RolledRecharge[] = [],
): { after: CharacterState; changes: RestChange[] } {
  const rested = (from: CharacterState) =>
    restedState(definition, derived, from, length, picked, features, recharges);
  const after = spendsAfterRest(definition, length)
    ? spentState(definition, derived, rested(state), spends).state
    : rested(spentState(definition, derived, state, spends).state);
  const changes = restChanges(
    definition,
    derived,
    sheetState(derived, state),
    after,
    features,
    length === "long" ? recharges : [],
  );
  return { after, changes };
}
