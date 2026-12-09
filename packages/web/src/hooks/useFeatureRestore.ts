import {
  type CharacterDerived,
  type CharacterState,
  type ContentRef,
  poolDiceSpent,
  type RollRecord,
  restoredState,
  restoreFor,
  slotSpent,
} from "@dnd/character";
import { rollDice } from "@dnd/dice";
import { useContext, useState } from "react";
import { OnRolled } from "../components/rollerContext.ts";
import { diceRange, typedResult, typedRoll } from "../lib/typedRoll.ts";
import { useRecordRoll } from "./useRecordRoll.ts";
import { useRolling } from "./useRolling.ts";

type Restore = CharacterDerived["featureRestores"][number];

const ROLL_TYPE = { heal: "healing", tempHp: "temporary-hp" } as const;

type Parts = Omit<RollRecord, "type" | "label">;

/** The dice plus the bonus as notation, or undefined for a bonus alone, which notation cannot start with. */
function notationOf({ dice, bonus }: Pick<Restore, "dice" | "bonus">): string | undefined {
  if (dice === null) return undefined;
  const sign = bonus < 0 ? "-" : "+";
  return bonus === 0 ? dice : `${dice}${sign}${Math.abs(bonus)}`;
}

/** The dice plus the bonus, rolled; a bonus alone is its own total. */
function rolled(restore: Restore): Parts {
  const notation = notationOf(restore);
  if (notation === undefined) {
    const { bonus } = restore;
    return { notation: String(bonus), total: bonus, dice: [], modifier: bonus, critical: false };
  }
  return rollDice(notation);
}

type RestoreEntry = { label: string; min: number; max: number };

/** The restores of `feature` that roll dice, which the player types where rolling is off. */
function rollingRestores(derived: CharacterDerived, feature: ContentRef, count: number) {
  return derived.featureRestores
    .filter(
      (restore) =>
        restore.feature.name === feature.name &&
        restore.feature.source === feature.source &&
        !restore.all,
    )
    .map((restore) => ({ restore, ...restoreFor(restore, count) }))
    .flatMap(({ restore, dice, bonus }) => {
      const notation = notationOf({ dice, bonus });
      return dice === null || notation === undefined ? [] : [{ restore, dice, notation }];
    });
}

/** The fields one use of `feature` asks for in place of its rolls, at `count`. */
function restoreEntries(
  derived: CharacterDerived,
  feature: ContentRef,
  count: number,
): RestoreEntry[] {
  return rollingRestores(derived, feature, count).map(({ restore, dice }) => ({
    label: restore.kind === "heal" ? "Healing" : "Temporary hit points",
    ...diceRange(dice),
  }));
}

/** What the fields hold as numbers, or undefined while one is blank or out of range. */
function enteredTotals(
  entries: readonly RestoreEntry[],
  values: readonly string[],
): number[] | undefined {
  const totals = entries.map(({ min, max }, index) => typedResult(values[index] ?? "", min, max));
  return totals.every((total) => total !== undefined) ? totals : undefined;
}

/** Each restore that rolls takes the next of `totals` in place of its dice. */
function entered(totals: readonly number[]): (restore: Restore) => Parts {
  let next = 0;
  return (restore) => {
    const notation = notationOf(restore);
    return notation === undefined ? rolled(restore) : typedRoll(notation, totals[next++] ?? 0);
  };
}

const points = (amount: number, temporary = false) =>
  `${amount} ${temporary ? "temporary " : ""}hit point${amount === 1 ? "" : "s"}`;

function said({ kind, others, replaces }: Restore, amount: number, before: CharacterState) {
  if (others && kind === "heal") return `${points(amount)} to restore to another creature`;
  if (others) return `${points(amount, true)} to give another creature`;
  if (kind === "heal") return `regained ${points(amount)}`;
  return !replaces && before.hitPoints.temporary > amount
    ? `kept ${points(before.hitPoints.temporary, true)} over ${amount}`
    : `gained ${points(amount, true)}`;
}

/** What the player chose for an amount per choice, in the words that follow the restore. */
const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);

const CHOSEN_WORDS = {
  slotLevel: (count: number) => ` from a level ${count} slot`,
  spellLevel: (count: number) => ` from a level ${count} spell`,
  die: (count: number) => ` from ${count} ${plural(count, "die", "dice")}`,
  targetHitDie: (count: number) =>
    ` for a target with ${count} Hit ${plural(count, "Die", "Dice")}`,
  creature: (count: number) => ` for ${count} ${plural(count, "creature", "creatures")}`,
};

const chosenWords = ({ per }: Restore, count: number, necromancy: boolean) => {
  if (!per) return "";
  const words = CHOSEN_WORDS[per.unit](count);
  return necromancy && per.necromancy ? words.replace(" spell", " Necromancy spell") : words;
};

/**
 * What one use of `feature` restores, rolled: each of its restores landed on `state` by
 * `restoredState`, what to announce, and the rolls under the feature's name. An amount per
 * choice is multiplied by `count`, the slot or spell level or creatures the player chose, and a
 * slot level also spends a slot of that level. `necromancy` says the spell is a Necromancy spell.
 */
export function featureRestore(
  derived: CharacterDerived,
  feature: ContentRef,
  state: CharacterState,
  count = 1,
  roll: (restore: Restore) => Parts = rolled,
  necromancy = false,
): { state: CharacterState; text: string[]; rolls: RollRecord[] } {
  const restores = derived.featureRestores.filter(
    (restore) => restore.feature.name === feature.name && restore.feature.source === feature.source,
  );
  const per = restores.find((restore) => restore.per)?.per;
  const spent =
    per?.unit === "slotLevel"
      ? slotSpent(derived, state, { via: "slot", level: count, left: null })
      : per?.pool
        ? poolDiceSpent(derived, state, per.pool, count)
        : state;
  return restores.reduce<{ state: CharacterState; text: string[]; rolls: RollRecord[] }>(
    (into, restore) => {
      if (restore.all) {
        into.text.push(`${feature.name}: all hit points to restore to another creature`);
        return into;
      }
      const record = roll({ ...restore, ...restoreFor(restore, count, necromancy) });
      const landed = restoredState(derived, into.state, restore, record.total);
      return {
        state: landed.state,
        text: [
          ...into.text,
          `${feature.name}: ${said(restore, landed.amount, into.state)}${chosenWords(restore, count, necromancy)}`,
        ],
        rolls: [...into.rolls, { type: ROLL_TYPE[restore.kind], label: feature.name, ...record }],
      };
    },
    { state: spent, text: [], rolls: [] },
  );
}

/**
 * What one use of a held feature restores, for the caller to write with its spend as one state
 * write. `restore` rolls it; where Display has rolling off it takes the dice totals the player
 * typed in `entry`'s fields instead, one for each restore that rolls, and logs nothing. `log`
 * records the rolls once that write lands. A feature that restores nothing leaves `state` as
 * given.
 */
export function useFeatureRestore(characterId: string) {
  const record = useRecordRoll(characterId);
  const onRolled = useContext(OnRolled);
  const rolling = useRolling();
  const [values, setValues] = useState<string[]>([]);

  /** The fields the player types the dice into, and whether one is still missing. */
  function entry(derived: CharacterDerived | undefined, feature: ContentRef, count = 1) {
    const entries = rolling || !derived ? [] : restoreEntries(derived, feature, count);
    const waiting = !rolling && enteredTotals(entries, values) === undefined;
    return { entries, values, onChange: setValues, waiting };
  }

  function restore(
    derived: CharacterDerived,
    feature: ContentRef,
    state: CharacterState,
    count = 1,
    necromancy = false,
  ) {
    const typed = rolling
      ? undefined
      : enteredTotals(restoreEntries(derived, feature, count), values);
    const restored = featureRestore(
      derived,
      feature,
      state,
      count,
      typed && entered(typed),
      necromancy,
    );
    return {
      ...restored,
      log: () => {
        if (!typed) {
          for (const roll of restored.rolls) record.mutate(roll, { onSuccess: onRolled });
        } else setValues([]);
      },
    };
  }

  return { restore, entry };
}
