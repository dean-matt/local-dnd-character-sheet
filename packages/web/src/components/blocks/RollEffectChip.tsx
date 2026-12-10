import { netRollEffect, type RollEffectEntry } from "@dnd/character";
import { CHIP, CONDITIONAL_CHIP } from "../../lib/chipStyles.ts";
import { netEffectLabel, ROLL_EFFECT_MODE } from "../../lib/rollEffectLabel.ts";
import { Popover } from "../Popover.tsx";
import { FailureChips } from "./FailureChips.tsx";
import { RollEffectLines } from "./RollEffectLines.tsx";

/**
 * The advantage or disadvantage on one roll, as one chip that opens each effect with its
 * source and the net result. A conditional effect draws the chip in outline with an
 * asterisk, because only the table knows whether its condition holds.
 * An ability check names its `check` origin, such as Stealth, and takes a FAIL chip beside it
 * for each automatic failure a held condition offers, such as Blinded's on a check that needs
 * sight, which logs the check as that failure without rolling.
 */
export function RollEffectChip({
  roll,
  effects,
  check,
}: {
  /** The roll the chip marks, such as "Stealth check", for its accessible name. */
  roll: string;
  effects: readonly RollEffectEntry[];
  check?: string;
}) {
  const net = netRollEffect(effects);
  const result = netEffectLabel(effects);
  const fill = net?.conditional ? CONDITIONAL_CHIP : "border-accent bg-accent text-white";
  return (
    <>
      {net && (
        <Popover
          trigger={
            <span
              className={`${CHIP} ${fill} inline-block whitespace-nowrap leading-3 ${net.mode === "cancel" ? "line-through" : ""}`}
            >
              {ROLL_EFFECT_MODE[net.mode].chip}
              {net.conditional && "*"}
            </span>
          }
          triggerLabel={`${roll}: ${result}`}
          label={`${roll} advantage and disadvantage`}
        >
          <RollEffectLines effects={effects} />
        </Popover>
      )}
      {check !== undefined && <FailureChips roll={roll} origin={check} />}
    </>
  );
}
