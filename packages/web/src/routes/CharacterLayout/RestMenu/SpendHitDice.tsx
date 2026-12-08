import {
  atHitPointMaximum,
  type CharacterDerived,
  type CharacterRecord,
  type CharacterState,
  countedForm,
  deathSaveStatus,
  derivedValue,
  type HitDie,
  type HitDieCondition,
  hitDieSpendNotation,
  hitDieSpentState,
  sheetState,
} from "@dnd/character";
import { rollDice } from "@dnd/dice";
import { useState } from "react";
import { Announcer } from "../../../components/Announcer.tsx";
import { CalculatedDie } from "./CalculatedDie.tsx";
import type { AppliedSpend, DialogSpend } from "./restChanges.ts";
import { useTypedSpend } from "./useTypedSpend.tsx";

const signed = (modifier: number) => (modifier < 0 ? `- ${-modifier}` : `+ ${modifier}`);

const CONDITION_LABEL: Record<HitDieCondition, string> = {
  dodge: "Taking the Dodge action",
  meal: "Ate the meal Chef cooked",
  vessel: "In the vessel",
};

/** A hit die rolled: the face, the extra dice and the roll to log. */
function rolledSpend(notation: string, die: HitDie) {
  const made = rollDice(notation);
  const face = made.dice[0]?.value ?? 0;
  return {
    face,
    extra: made.total - face - made.modifier,
    roll: {
      type: "hit-die" as const,
      label: `Hit die d${die}`,
      notation: made.notation,
      total: made.total,
      dice: made.dice,
      modifier: made.modifier,
      critical: made.critical,
    },
  };
}

const FORM_LABEL = { wildShape: "Wild Shape", polymorph: "Polymorph" };
/** "d8: rolled 5 + 2 (Con) = 7 HP", with a note where the rules floor or the maximum cut it short. */
function describeSpend({
  die,
  face,
  modifier,
  added,
  regained,
  amount,
}: AppliedSpend<DialogSpend>) {
  const notes = [
    face + modifier < regained - added && `floored to ${regained - added}`,
    amount < regained && "capped at max HP",
  ].filter(Boolean);
  const note = notes.length ? ` (${notes.join(", ")})` : "";
  const more = added === 0 ? "" : ` ${signed(added)} (features)`;
  return `d${die}: rolled ${face} ${signed(modifier)} (Con)${more} = ${amount} HP${note}`;
}

/**
 * One button per hit die size, each spending a die of that size: it rolls the die with the
 * Constitution modifier and hands `onChange` the spends with it added, writing nothing.
 * `state` is the state after `spends`, so the pools and the faces show them.
 * `spends` holds only those `spentState` applied. Undo hands back the spends without the
 * latest. A held feature that adds to a spend under a condition offers it as a checkbox; the
 * spends rolled while it is checked state it, and add what the feature gives. A pool with none left, a dead character, a form with counted hit points,
 * or hit points at their maximum makes the roll buttons unavailable, and `busy` makes every
 * control unavailable. Each pool draws a die face per die: a die spent in this dialog shows
 * what it regained, a remaining die is blank. The hit points a pool regained show under its
 * row, and each spend and undo is announced in full.
 */
export function SpendHitDice({
  character,
  derived,
  state,
  spends,
  busy,
  onChange,
}: {
  character: CharacterRecord;
  derived: CharacterDerived;
  state: CharacterState;
  spends: readonly AppliedSpend<DialogSpend>[];
  busy: boolean;
  onChange: (spends: DialogSpend[]) => void;
}) {
  const [announced, setAnnounced] = useState({ text: "", count: 0 });
  const [stated, setStated] = useState<HitDieCondition[]>([]);
  const offered = [...new Set(derived.hitDieConditions.map(({ when }) => when))];
  const entry = useTypedSpend(
    derived,
    offered.filter((when) => stated.includes(when)),
  );
  const pools = sheetState(derived, state).hitDice;
  const maximum = derivedValue(derived.hitPointMaximum);
  const current = state.hitPoints.current ?? maximum;
  const dead = deathSaveStatus(derived, state) === "dead";
  const form = countedForm(state)?.key;
  const shaped = form !== undefined;
  const none = pools.every((pool) => pool.remaining < 1);
  const full = atHitPointMaximum(derived, state);
  const unavailable = dead || shaped || none || full;
  const latest = spends.at(-1);

  function announce(text: string) {
    setAnnounced(({ count }) => ({ text, count: count + 1 }));
  }

  function spend(die: HitDie) {
    if (busy) return;
    const modifier = derivedValue(derived.abilityModifiers.con);
    const conditions = offered.filter((when) => stated.includes(when));
    const picked = entry.rolling
      ? rolledSpend(hitDieSpendNotation(derived, die, conditions), die)
      : entry.take(die);
    if (!picked) return;
    const { face, extra, roll } = picked;
    const result = hitDieSpentState(character.definition, derived, state, die, face, {
      conditions,
      extra,
    });
    if (!result) return;
    const hitPoints = result.state.hitPoints.current ?? maximum;
    onChange([...spends, { die, face, conditions, extra, roll }]);
    announce(
      `d${die}: rolled ${face} ${signed(modifier)}, regained ${hitPoints - current} hit points. Hit points ${hitPoints} of ${maximum}.`,
    );
  }

  function undo() {
    if (busy || !latest) return;
    onChange(spends.slice(0, -1));
    announce(
      `Undid the d${latest.die} spend: ${latest.amount} hit points removed. Hit points ${current - latest.amount} of ${maximum}.`,
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <h3 className="font-semibold">Spend hit dice</h3>
      {offered.length > 0 && (
        <fieldset className="flex flex-wrap gap-x-4 gap-y-1">
          <legend className="text-muted text-row">The next die spent</legend>
          {offered.map((when) => (
            <label key={when} className="flex min-h-11 items-center gap-2 text-row">
              <input
                type="checkbox"
                checked={stated.includes(when)}
                disabled={busy}
                onChange={(event) =>
                  setStated(
                    event.target.checked
                      ? [...stated, when]
                      : stated.filter((each) => each !== when),
                  )
                }
              />
              {CONDITION_LABEL[when]}
            </label>
          ))}
        </fieldset>
      )}
      {entry.extra()}
      <ul className="flex flex-col gap-2">
        {pools.map((pool) => {
          const blocked = unavailable || pool.remaining < 1;
          const used = pool.total - pool.remaining;
          const here = spends.filter((each) => each.die === pool.die);
          const results = used > 0 ? here.slice(-used) : [];
          const regained = here.reduce((sum, each) => sum + each.amount, 0);
          return (
            <li key={pool.die} className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-3">
                {entry.face(pool.die)}
                <button
                  type="button"
                  aria-label={`${entry.verb} d${pool.die}, ${pool.remaining} of ${pool.total} left`}
                  aria-disabled={blocked || busy}
                  onClick={() => (blocked ? undefined : spend(pool.die))}
                  className="min-h-11 rounded-control border border-border px-3 font-semibold text-row hover:bg-subtle aria-disabled:cursor-not-allowed aria-disabled:text-muted"
                >
                  {`${entry.verb} d${pool.die}`}
                </button>
                <span className="flex flex-wrap gap-1">
                  {Array.from({ length: pool.total }, (_, index) => {
                    const result =
                      index < used ? results[index - (used - results.length)] : undefined;
                    const filled = `bg-accent text-white forced-colors:bg-[Highlight] forced-colors:text-[HighlightText]`;
                    const face =
                      "grid size-8 place-items-center rounded-control border-[1.5px] border-accent font-semibold text-row";
                    if (result) {
                      return (
                        <CalculatedDie
                          // biome-ignore lint/suspicious/noArrayIndexKey: dice in a pool are interchangeable.
                          key={index}
                          result={{ amount: result.amount, calculation: describeSpend(result) }}
                          className={`${face} ${filled}`}
                        />
                      );
                    }
                    return (
                      <span
                        // biome-ignore lint/suspicious/noArrayIndexKey: dice in a pool are interchangeable.
                        key={index}
                        role="img"
                        aria-label={`d${pool.die}, ${index < used ? "spent" : "not spent"}`}
                        className={`${face} ${index < used ? filled : ""}`}
                      />
                    );
                  })}
                </span>
                <span className="text-muted text-row">
                  {`d${pool.die} · ${pool.remaining} of ${pool.total} left`}
                </span>
              </div>
              {regained > 0 && <p className="text-row">{`+${regained} HP`}</p>}
            </li>
          );
        })}
      </ul>
      {unavailable && (
        <p className="text-muted text-row">
          {dead
            ? `${character.name} is dead.`
            : shaped
              ? `Hit dice wait until the ${FORM_LABEL[form]} ends.`
              : none
                ? "No hit dice remain."
                : "Hit points are full."}
        </p>
      )}
      <button
        type="button"
        aria-label="Undo the latest hit die spent"
        aria-disabled={!latest || busy}
        onClick={undo}
        className="min-h-11 self-start rounded-control border border-border px-3 font-semibold text-row hover:bg-subtle aria-disabled:cursor-not-allowed aria-disabled:text-muted"
      >
        Undo
      </button>
      <Announcer announced={announced} />
    </div>
  );
}
