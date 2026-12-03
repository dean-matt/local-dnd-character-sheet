import { type RollEffectEntry, VEX } from "@dnd/character";
import { type ComponentProps, useState } from "react";
import { ModeRoll } from "../../../ModeRoll.tsx";
import type { RollBonusButton } from "../../../RollBonusButton.tsx";

const FLANKING: RollEffectEntry = { source: "Flanking", mode: "advantage", roll: "attack" };
const VEXED: RollEffectEntry = { source: VEX, mode: "advantage", roll: "attack" };

type Terms = ComponentProps<typeof RollBonusButton>["terms"];

/** The attack's terms, or its bonus as one term where it names none, with flanking's 2 after them. */
const plusFlanking = (terms: Terms, bonus: number): Terms => [
  ...(terms ?? [{ source: "Attack bonus", value: bonus }]),
  { source: "Flanking", value: 2 },
];

/**
 * An attack's roll button with the mode it rolls in: the net of the advantage and
 * disadvantage on it to start, changed by the player. The sources of every effect, a
 * conditional one included, are spoken with the control. Where the table plays `flanking`, a
 * melee attack offers a Flanking checkbox: as advantage it joins the effects, as a bonus it adds 2
 * and the roll's label names it, so the log shows what the total holds. Each of `riders` is
 * a die that rolls with the d20, named in the label as well. While a Vex is waiting, `vex` offers
 * it as a checkbox, ticked to start, since the sheet cannot tell which creature the attack aims
 * at: ticked, it joins the effects, and a logged roll takes it.
 */
export function AttackRoll({
  label,
  type,
  origin,
  bonus,
  terms,
  effects,
  beforeRoll,
  critAt,
  flanking,
  riders = [],
  vex,
  onRolled,
}: Pick<
  ComponentProps<typeof RollBonusButton>,
  "label" | "type" | "origin" | "bonus" | "terms" | "critAt" | "onRolled"
> & {
  effects: readonly RollEffectEntry[];
  beforeRoll?: () => Promise<boolean>;
  /** The table's flanking rule where this attack is melee, else absent or `none`. */
  flanking?: "none" | "advantage" | "bonus";
  riders?: readonly { source: string; dice: string }[];
  /** Takes the waiting Vex; absent while none waits. */
  vex?: () => void;
}) {
  const [flanked, setFlanked] = useState(false);
  const [vexing, setVexing] = useState(true);
  const [waiting, setWaiting] = useState(vex !== undefined);
  if (waiting !== (vex !== undefined)) {
    setWaiting(vex !== undefined);
    setVexing(true);
  }
  const vexed = vex !== undefined && vexing;
  const flanks = flanking !== undefined && flanking !== "none";
  const flankedBy = flanks && flanked ? flanking : null;
  const flankingBonus = flankedBy === "bonus";
  const named = riders.map(({ source }) => ` with ${source}`).join("");
  return (
    <ModeRoll
      effects={[
        ...effects,
        ...(flankedBy === "advantage" ? [FLANKING] : []),
        ...(vexed ? [VEXED] : []),
      ]}
      modeLabel={label}
      label={`${label}${flankedBy ? ` while flanking${flankingBonus ? " +2" : ""}` : ""}${named}`}
      rider={riders.map(({ dice }) => `+${dice}`).join("")}
      type={type}
      origin={origin}
      terms={flankingBonus ? plusFlanking(terms, bonus) : terms}
      bonus={flankingBonus ? bonus + 2 : bonus}
      beforeRoll={beforeRoll}
      critAt={critAt}
      onRolled={(hit, logged, rolled) => {
        onRolled?.(hit, logged, rolled);
        if (logged && vexed) vex();
      }}
    >
      {flanks && (
        <label className="flex items-center gap-1 text-label">
          <input
            type="checkbox"
            checked={flanked}
            onChange={(event) => setFlanked(event.target.checked)}
          />
          Flanking
        </label>
      )}
      {vex && (
        <label className="flex items-center gap-1 text-label">
          <input
            type="checkbox"
            checked={vexing}
            onChange={(event) => setVexing(event.target.checked)}
          />
          {VEX}
        </label>
      )}
    </ModeRoll>
  );
}
