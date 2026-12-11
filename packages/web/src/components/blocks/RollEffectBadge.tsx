import type { RollEffectEntry } from "@dnd/character";
import { CHIP, CONDITIONAL_CHIP } from "../../lib/chipStyles.ts";
import { ROLL_EFFECT_MODE } from "../../lib/rollEffectLabel.ts";

/**
 * The chip for one roll effect or a roll's net: ADV, DIS or, where they cancel, ADV/DIS struck
 * through. A conditional one is outlined with an asterisk. `large` sizes it to sit beside a number.
 */
export function RollEffectBadge({
  mode,
  conditional,
  large = false,
}: {
  mode: RollEffectEntry["mode"] | "cancel";
  conditional: boolean;
  large?: boolean;
}) {
  const fill = conditional ? CONDITIONAL_CHIP : "border-accent bg-accent text-white";
  return (
    <span
      className={`${CHIP} ${fill} inline-block whitespace-nowrap ${large ? "px-2.5 py-1 text-title leading-none" : "leading-3"} ${mode === "cancel" ? "line-through" : ""}`}
    >
      {ROLL_EFFECT_MODE[mode].chip}
      {conditional && "*"}
    </span>
  );
}
