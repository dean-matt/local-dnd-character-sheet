import { type CharacterDerived, type CharacterState, effectRoundsLeft } from "@dnd/character";
import { X } from "lucide-react";
import { PILL } from "../../../../lib/chipStyles.ts";

/**
 * The effects of spells cast on the character and of items used on them that still run: a chip each, with the rounds it
 * has left in the encounter where it counts them, and a control that ends it. The caller
 * writes the ending.
 */
export function SpellEffects({
  state,
  startable,
  busy,
  onEnd,
}: {
  state: CharacterState;
  startable: CharacterDerived["startableFeatures"];
  busy: boolean;
  onEnd: (name: string) => void;
}) {
  const running = state.activeEffects.filter(
    ({ spell, item }) => spell !== undefined || item !== undefined,
  );
  if (running.length === 0) return null;
  return (
    <ul aria-label="Status effects" className="mt-2 flex flex-wrap gap-1">
      {running.map(({ name }) => {
        const rounds = startable.find((effect) => effect.name === name)?.rounds;
        const left = rounds === undefined ? null : effectRoundsLeft(state, name, rounds);
        return (
          <li key={name} className={`${PILL} flex items-center gap-1`}>
            {name}
            {left !== null && (
              <span className="text-muted tabular-nums">
                {left} {left === 1 ? "round" : "rounds"} left
              </span>
            )}
            <button
              type="button"
              aria-label={`End ${name}`}
              aria-disabled={busy}
              onClick={() => !busy && onEnd(name)}
              className="text-muted hover:text-ink"
            >
              <X size={12} aria-hidden />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
