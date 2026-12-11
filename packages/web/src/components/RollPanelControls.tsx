import type { RollEffectEntry, RollOption } from "@dnd/character";
import type { ReactNode } from "react";
import { parseExtraDie } from "../lib/extraDie.ts";
import { MODES, type Mode } from "../lib/rollModes.ts";
import { doing, optionKey } from "../lib/rollOption.ts";
import { ExtraDieInput } from "./ExtraDieInput.tsx";
import { OptionToggle } from "./OptionToggle.tsx";

/** Disadvantage to the left of advantage, as the panel reads low to high. */
const ORDER: readonly Mode[] = ["disadvantage", "normal", "advantage"];

/** A roll's controls in its row's options popover, each a toggle. */
export function RollPanelControls({
  label,
  mode,
  pick,
  names,
  sources,
  conditional,
  ticked,
  toggle,
  held,
  inspired,
  inspire,
  extra,
  setExtra,
  extraError,
  children,
}: {
  label: string;
  mode: Mode;
  pick: (mode: Mode) => void;
  names: readonly string[];
  sources: string;
  conditional: readonly (RollEffectEntry | RollOption)[];
  ticked: ReadonlySet<string>;
  toggle: (key: string, on: boolean) => void;
  held: number | null;
  inspired: boolean;
  inspire: (on: boolean) => void;
  extra: string;
  setExtra: (extra: string) => void;
  extraError: string;
  children?: ReactNode;
}) {
  const { error } = parseExtraDie(extra);
  return (
    <span className="flex flex-col gap-1">
      {/* biome-ignore lint/a11y/useSemanticElements: <fieldset> groups form fields; this groups three toggle buttons. */}
      <span
        role="group"
        aria-label={`${label} mode`}
        aria-describedby={names.length > 0 ? sources : undefined}
        className="flex flex-wrap gap-1"
      >
        {[...MODES]
          .sort((a, b) => ORDER.indexOf(a.value) - ORDER.indexOf(b.value))
          .map(({ value, label: text }) => (
            <OptionToggle key={value} pressed={mode === value} onToggle={() => pick(value)}>
              {text}
            </OptionToggle>
          ))}
      </span>
      {names.length > 0 && (
        <span id={sources} className="text-label text-muted">
          {names.join("; ")}
        </span>
      )}
      <span className="flex flex-wrap items-center gap-1">
        {children}
        {conditional.map((entry) => (
          <OptionToggle
            key={optionKey(entry)}
            pressed={ticked.has(optionKey(entry))}
            onToggle={(on) => toggle(optionKey(entry), on)}
            label={`${entry.source}: ${doing(entry)} ${entry.condition}`}
            title={entry.condition}
          >
            {entry.source} {doing(entry)}
          </OptionToggle>
        ))}
        {held !== null && (
          <OptionToggle pressed={inspired} onToggle={inspire}>
            Bardic Inspiration d{held}
          </OptionToggle>
        )}
        <ExtraDieInput
          label={label}
          value={extra}
          onChange={setExtra}
          error={error}
          describedBy={extraError}
        />
        <span id={extraError} className="sr-only">
          {error}
        </span>
      </span>
    </span>
  );
}
