import { netRollEffect, type RollEffectEntry } from "@dnd/character";

export const ROLL_EFFECT_MODE = {
  advantage: { chip: "ADV", label: "Advantage" },
  disadvantage: { chip: "DIS", label: "Disadvantage" },
  cancel: { chip: "ADV/DIS", label: "Advantage and disadvantage cancel" },
} as const;

/** The net of `effects` in words, such as "Advantage if every condition holds", or null where none applies. */
export function netEffectLabel(effects: readonly RollEffectEntry[]): string | null {
  const net = netRollEffect(effects);
  return net
    ? `${ROLL_EFFECT_MODE[net.mode].label}${net.conditional ? " if every condition holds" : ""}`
    : null;
}
