import { netRollEffect, type RollEffectEntry } from "@dnd/character";
import { BREAKDOWN_WIDTH } from "../../lib/breakdownStyles.ts";
import { netEffectLabel } from "../../lib/rollEffectLabel.ts";
import { Popover } from "../Popover.tsx";
import { FailureChips } from "./FailureChips.tsx";
import { RollEffectBadge } from "./RollEffectBadge.tsx";
import { RollModeColumn } from "./RollModeColumn.tsx";

/**
 * The advantage or disadvantage on one roll, as one chip that opens a Roll mode column: the net
 * chip, then each source with its own. A conditional effect draws the chip in outline with an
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
  return (
    <>
      {net && (
        <Popover
          trigger={<RollEffectBadge mode={net.mode} conditional={net.conditional} />}
          triggerLabel={`${roll}: ${result}`}
          label={`${roll} advantage and disadvantage`}
          wide
        >
          <div className={`flex flex-col ${BREAKDOWN_WIDTH[1]}`}>
            <RollModeColumn effects={effects} />
          </div>
        </Popover>
      )}
      {check !== undefined && <FailureChips roll={roll} origin={check} />}
    </>
  );
}
