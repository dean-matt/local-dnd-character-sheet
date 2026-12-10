import type { RollEffectEntry } from "@dnd/character";
import { netEffectLabel, ROLL_EFFECT_MODE } from "../../lib/rollEffectLabel.ts";

/** Each advantage and disadvantage on a roll with its source, then the net; nothing where none applies. */
export function RollEffectLines({ effects }: { effects: readonly RollEffectEntry[] }) {
  const result = netEffectLabel(effects);
  if (!result) return null;
  const lines = [
    ...new Set(
      effects.map(
        ({ source, mode, condition }) =>
          `${condition ? `${ROLL_EFFECT_MODE[mode].label} ${condition}` : ROLL_EFFECT_MODE[mode].label} (${source})`,
      ),
    ),
  ];
  return (
    <div>
      <ul>
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <p className="mt-1 font-semibold">{result}</p>
    </div>
  );
}
