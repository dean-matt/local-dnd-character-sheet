import type { RollEffectEntry } from "@dnd/character";
import { ROLL_EFFECT_MODE } from "../../lib/rollEffectLabel.ts";
import { RollEffectBadge } from "./RollEffectBadge.tsx";

/** Each distinct effect once, as its chip, source and condition. */
export function RollEffectSources({ effects }: { effects: readonly RollEffectEntry[] }) {
  const seen = new Set<string>();
  return (
    <ul className="flex flex-col gap-1.5">
      {effects.map(({ mode, source, condition }) => {
        const key = `${mode}|${source}|${condition ?? ""}`;
        if (seen.has(key)) return null;
        seen.add(key);
        return (
          <li key={key} className="flex items-start justify-between gap-4">
            <span>
              <span className="sr-only">{ROLL_EFFECT_MODE[mode].label}: </span>
              {source}
              {condition && <span className="block text-label text-muted">{condition}</span>}
            </span>
            <RollEffectBadge mode={mode} conditional={condition !== undefined} />
          </li>
        );
      })}
    </ul>
  );
}
