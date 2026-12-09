import {
  type CharacterDerived,
  type CharacterState,
  type ContentRef,
  poolDiceLeft,
  spellCastOptions,
} from "@dnd/character";

/**
 * What the player chooses for an amount per choice: the slot or spell level, the creatures or
 * the dice, among `values`, and whether the spell is a Necromancy spell where `necromancy`.
 */
export type RestoreChoice = {
  unit: "slotLevel" | "spellLevel" | "creature" | "die" | "targetHitDie";
  values: number[];
  necromancy?: true;
};

/** The most Hit Dice a target offered to a `targetHitDie` amount has: a creature of level 20. */
const MOST_TARGET_HIT_DICE = 20;

const SPELL_LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9];

/**
 * The choice a use of `feature` asks for, or null where none of its restores lands per choice. A
 * pact slot is not offered, so a slot level is one the sheet's spell slots still hold.
 */
export function restoreChoice(
  derived: CharacterDerived,
  state: CharacterState,
  feature: ContentRef,
): RestoreChoice | null {
  const per = derived.featureRestores.find(
    (restore) =>
      restore.per &&
      restore.feature.name === feature.name &&
      restore.feature.source === feature.source,
  )?.per;
  if (!per) return null;
  if (per.unit === "slotLevel") {
    const values = spellCastOptions({ level: 1, ritual: false }, derived, state)
      .filter(({ via, left }) => via === "slot" && left !== null && left > 0)
      .map(({ level }) => level);
    return { unit: per.unit, values };
  }
  if (per.unit === "spellLevel") {
    return { unit: per.unit, values: SPELL_LEVELS, ...(per.necromancy && { necromancy: true }) };
  }
  const most = Math.min(
    per.unit === "targetHitDie" ? MOST_TARGET_HIT_DICE : (per.most ?? 1),
    (per.pool === undefined ? null : poolDiceLeft(derived, state, per.pool)) ??
      Number.POSITIVE_INFINITY,
  );
  return { unit: per.unit, values: Array.from({ length: most }, (_, index) => index + 1) };
}

/** The value the player picked while it is still offered, else the first offered, else 1. */
export const chosenValue = (choice: RestoreChoice | null, picked: number | null) =>
  choice === null
    ? 1
    : picked !== null && choice.values.includes(picked)
      ? picked
      : (choice.values[0] ?? 1);

/** Why the use is refused: the choice offers no value, for want of a spell slot or a die in the pool. */
export const choiceBlocked = (choice: RestoreChoice | null) =>
  choice?.values.length === 0
    ? choice.unit === "slotLevel"
      ? "No spell slot left."
      : "No dice left in the pool."
    : null;

/** Whether a feature with no uses, no effect to start and no Use restores something the player rolls. */
export const restoresWithoutUse = (
  derived: CharacterDerived | undefined,
  { name }: { name: string },
  source: string,
  plain: boolean,
) =>
  plain &&
  !!derived?.featureRestores.some(
    ({ feature, on }) => feature.name === name && feature.source === source && !on,
  );
