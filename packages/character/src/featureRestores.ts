/**
 * What a use of each held feature restores, read from its recorded `heal` and `tempHp`
 * mechanics, and the state a rolled amount leaves.
 */
import type { CharacterDerived } from "./characterDerived.ts";
import { withClassResource } from "./classResources.ts";
import { pickedNamesOf } from "./featGrants.ts";
import { type Mechanic, mechanicsOfKind } from "./featureMechanics.ts";
import { type Held, type HoldsFeatures, heldFeatures } from "./heldFeatures.ts";
import { healedState } from "./hitPointChange.ts";
import { refKey } from "./keys.ts";
import type { Ability } from "./refs.ts";
import { sheetState } from "./rest.ts";
import type { CharacterState } from "./state.ts";
import { classLevels } from "./summaries.ts";

type Restore = CharacterDerived["featureRestores"][number];
type RestoreMechanic = Extract<Mechanic, { kind: "heal" | "tempHp" }>;
type HitDieMechanic = Extract<Mechanic, { kind: "hitDie" }>;

/**
 * What a restore reads off the sheet: a class table column's cell at the character's level, the
 * size of the dice a class pool holds, an ability's modifier, the proficiency bonus and the hit
 * point maximum the sheet shows.
 */
export type RestoreSheet = {
  column: (key: string) => string | undefined;
  die: (pool: string) => number | undefined;
  modifier: (ability: Ability) => number;
  proficiency: number;
  hitPointMaximum: number;
};

/** The dice and bonus `mechanic` restores at `levels` in its feature's class; null where the sheet prints no cell. */
function amount(
  {
    dice,
    bonus = [],
    times = 1,
    scales = [],
    bonusAtLeast,
  }: Pick<RestoreMechanic, "dice" | "bonus" | "times" | "scales" | "bonusAtLeast">,
  levels: number,
  sheet: RestoreSheet,
): Pick<Restore, "dice" | "bonus"> | null {
  const scaled = scales.filter((scale) => levels >= scale.level).at(-1);
  const rolled =
    typeof dice !== "object"
      ? (scaled?.dice ?? dice)
      : "pool" in dice
        ? `1d${sheet.die(dice.pool) ?? dice.die}`
        : sheet.column(dice.column);
  if (typeof dice === "object" && rolled === undefined) return null;
  const terms = scaled?.bonus === undefined ? bonus : [scaled.bonus];
  const sum = terms.reduce<number>((total, term) => {
    if (typeof term === "number") return total + term;
    if (term === "level") return total + levels;
    if (term === "proficiency") return total + sheet.proficiency;
    if (term === "halfMaximum") return total + Math.floor(sheet.hitPointMaximum / 2);
    return total + sheet.modifier(term);
  }, 0);
  return {
    dice: rolled ?? null,
    bonus: (bonusAtLeast === undefined ? sum : Math.max(sum, bonusAtLeast)) * times,
  };
}

/** The most choices an amount per choice takes: an ability's modifier or half the levels, at least one; null where unlimited. */
const mostChoices = (most: RestoreMechanic["most"], levels: number, sheet: RestoreSheet) =>
  most ? Math.max(1, most === "halfLevel" ? Math.floor(levels / 2) : sheet.modifier(most)) : null;

/** The restore a held feature's `mechanic` gives; none where its option is not the one picked, or its class has no levels. */
function restoreOf(
  definition: HoldsFeatures,
  held: Held,
  mechanic: RestoreMechanic,
  sheet: RestoreSheet,
): Restore[] {
  const { levelsIn, per, most, pool, necromancy, option } = mechanic;
  if (option && !pickedNamesOf(definition, held.entry, "option").includes(option)) return [];
  const levels = levelsIn
    ? (classLevels(definition).find(
        (group) => !("homebrewId" in group.class) && refKey(group.class) === refKey(levelsIn),
      )?.level ?? 0)
    : held.levels;
  const restored = levelsIn && levels === 0 ? null : amount(mechanic, levels, sheet);
  if (!restored) return [];
  return [
    {
      feature: held.ref,
      kind: mechanic.kind,
      ...restored,
      others: mechanic.others === true,
      ...(mechanic.kind === "heal" && mechanic.all && { all: true as const }),
      on: mechanic.on,
      ...(mechanic.kind === "tempHp" && mechanic.replaces === true && { replaces: true as const }),
      ...(per && {
        per: {
          unit: per,
          most: mostChoices(most, levels, sheet),
          ...(pool && { pool }),
          ...(necromancy && { necromancy }),
        },
      }),
    },
  ];
}

export function featureRestores(definition: HoldsFeatures, sheet: RestoreSheet): Restore[] {
  return heldFeatures(definition).flatMap((held) =>
    [...mechanicsOfKind(held.entry, "heal"), ...mechanicsOfKind(held.entry, "tempHp")].flatMap(
      (mechanic) => restoreOf(definition, held, mechanic, sheet),
    ),
  );
}

const floorOf = (floor: NonNullable<HitDieMechanic["floor"]> | undefined, constitution: number) =>
  floor ? Math.max(floor.atLeast, floor.twiceCon ? 2 * constitution : 0) : 0;

/**
 * The least a spent hit die regains under the held features: the most any of them sets
 * without a condition. Durable's minimum is on the total regained, the Constitution modifier included.
 */
export function featureHitDieFloor(definition: HoldsFeatures, constitution: number): number {
  return Math.max(
    0,
    ...heldFeatures(definition).flatMap(({ entry }) =>
      mechanicsOfKind(entry, "hitDie").flatMap(({ floor, when }) =>
        when ? [] : [floorOf(floor, constitution)],
      ),
    ),
  );
}

/**
 * What each held feature adds to a hit die spend that states its condition: the `floor`, the
 * extra `dice`, the `bonus` and the `temporary` hit points at the feature's level.
 */
export function featureHitDieConditions(
  definition: HoldsFeatures,
  sheet: RestoreSheet,
): CharacterDerived["hitDieConditions"] {
  return heldFeatures(definition).flatMap((held) =>
    mechanicsOfKind(held.entry, "hitDie").flatMap((mechanic) => {
      if (!mechanic.when) return [];
      const added = amount(mechanic, held.levels, sheet);
      return [
        {
          feature: held.ref,
          when: mechanic.when,
          floor: floorOf(mechanic.floor, sheet.modifier("con")),
          dice: added?.dice ?? null,
          bonus: added?.bonus ?? 0,
          temporary: amount({ bonus: mechanic.tempHp }, held.levels, sheet)?.bonus ?? 0,
        },
      ];
    }),
  );
}

const NOTATION = /^(\d+)d(\d+)$/;

/**
 * The dice and bonus of `restore` for `count` slot or spell levels, creatures or dice, or a
 * target of `count` Hit Dice, which adds one each; unchanged without a `per`. A `necromancy`
 * spell's level counts its own bonus where the restore has one.
 */
export function restoreFor(
  { dice, bonus, per }: Pick<Restore, "dice" | "bonus" | "per">,
  count: number,
  necromancy = false,
): Pick<Restore, "dice" | "bonus"> {
  if (!per) return { dice, bonus };
  if (per.unit === "targetHitDie") return { dice, bonus: bonus + count };
  const each = necromancy ? (per.necromancy ?? bonus) : bonus;
  const parts = dice === null ? null : NOTATION.exec(dice);
  return { dice: parts ? `${Number(parts[1]) * count}d${parts[2]}` : null, bonus: each * count };
}

/**
 * The state after `restore` lands for `total`, and the amount, at least 1: hit points healed by `healedState`,
 * or temporary hit points kept at the higher of the old and the new, or set over the old where
 * the restore `replaces`. A restore on another creature leaves the state as it was.
 */
export function restoredState(
  derived: Pick<CharacterDerived, "hitPointMaximum">,
  state: CharacterState,
  restore: Pick<Restore, "kind" | "others" | "replaces">,
  total: number,
): { state: CharacterState; amount: number } {
  const amount = Math.max(1, total);
  if (restore.others) return { state, amount };
  if (restore.kind === "heal") return { state: healedState(derived, state, amount).state, amount };
  const temporary = restore.replaces ? amount : Math.max(state.hitPoints.temporary, amount);
  return { state: { ...state, hitPoints: { ...state.hitPoints, temporary } }, amount };
}

type PoolSheet = Pick<CharacterDerived, "hitDice" | "spellSlots" | "pactSlots" | "classResources">;

const poolIndex = (derived: PoolSheet, pool: string) =>
  derived.classResources.findIndex((each) => each.key === pool);

/** The dice the class pool keyed `pool` still holds, 0 where the sheet has no such pool; null where it is unlimited. */
export function poolDiceLeft(derived: PoolSheet, state: CharacterState, pool: string) {
  const held = sheetState(derived, state).classResources[poolIndex(derived, pool)];
  if (!held) return 0;
  return held.maximum === null ? null : Math.max(0, held.maximum - held.expended);
}

/** The state with `count` dice of the class pool keyed `pool` expended; as given where the sheet has no such pool. */
export function poolDiceSpent(
  derived: PoolSheet,
  state: CharacterState,
  pool: string,
  count: number,
): CharacterState {
  const held = sheetState(derived, state).classResources[poolIndex(derived, pool)];
  return held ? withClassResource(state, { ...held, expended: held.expended + count }) : state;
}
