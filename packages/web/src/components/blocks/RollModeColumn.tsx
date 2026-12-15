import { netRollEffect, type RollEffectEntry } from "@dnd/character";
import { COLUMN, HEADER, TITLE } from "../../lib/breakdownStyles.ts";
import { netEffectLabel } from "../../lib/rollEffectLabel.ts";
import { RollEffectBadge } from "./RollEffectBadge.tsx";
import { RollEffectSources } from "./RollEffectSources.tsx";

/** A breakdown's Roll mode column, headed by the net chip with each source beneath; nothing where no effect applies. */
export function RollModeColumn({ effects }: { effects: readonly RollEffectEntry[] }) {
  const net = netRollEffect(effects);
  if (!net) return null;
  return (
    <section className={COLUMN}>
      <h4 className={HEADER}>
        <span className={TITLE}>Roll mode</span>
        <span>
          <span className="sr-only">{netEffectLabel(effects)}</span>
          <RollEffectBadge mode={net.mode} conditional={net.conditional} large />
        </span>
      </h4>
      <RollEffectSources effects={effects} />
    </section>
  );
}
