import { netRollEffect, type RollEffectEntry } from "@dnd/character";
import { CHIP, CONDITIONAL_CHIP } from "../../lib/chipStyles.ts";
import { Popover } from "../Popover.tsx";
import { FailureChips } from "./FailureChips.tsx";

const MODE = {
  advantage: { chip: "ADV", label: "Advantage" },
  disadvantage: { chip: "DIS", label: "Disadvantage" },
  cancel: { chip: "ADV/DIS", label: "Advantage and disadvantage cancel" },
} as const;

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
  const lines = [
    ...new Set(
      effects.map(
        ({ source, mode, condition }) =>
          `${condition ? `${MODE[mode].label} ${condition}` : MODE[mode].label} (${source})`,
      ),
    ),
  ];
  const result =
    net && `${MODE[net.mode].label}${net.conditional ? " if every condition holds" : ""}`;
  const fill = net?.conditional ? CONDITIONAL_CHIP : "border-accent bg-accent text-white";
  return (
    <>
      {net && (
        <Popover
          trigger={
            <span
              className={`${CHIP} ${fill} inline-block whitespace-nowrap leading-3 ${net.mode === "cancel" ? "line-through" : ""}`}
            >
              {MODE[net.mode].chip}
              {net.conditional && "*"}
            </span>
          }
          triggerLabel={`${roll}: ${result}`}
          label={`${roll} advantage and disadvantage`}
        >
          <ul>
            {lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p className="mt-1 font-semibold">{result}</p>
        </Popover>
      )}
      {check !== undefined && <FailureChips roll={roll} origin={check} />}
    </>
  );
}
