import type { RollEffectEntry, RollOption } from "@dnd/character";
import { type ReactNode, useContext } from "react";
import { parseExtraDie } from "../lib/extraDie.ts";
import { MODES, type Mode } from "../lib/rollModes.ts";
import { doing, optionKey } from "../lib/rollOption.ts";
import { BonusDieRow } from "./BonusDieRow.tsx";
import { RollEffectBadge } from "./blocks/RollEffectBadge.tsx";
import { OptionRow } from "./OptionRow.tsx";
import { OptionsColumn } from "./OptionsColumn.tsx";
import { OptionToggle } from "./OptionToggle.tsx";
import { RollOptionsAdds } from "./rollOptionsContext.ts";

/** Disadvantage to the left of advantage, as the popover reads low to high. */
const ORDER: readonly Mode[] = ["disadvantage", "normal", "advantage"];

/**
 * A roll's controls in its row's options popover, as two columns: the mode it rolls in, and the
 * options it adds, each a checkbox row. The sources of its advantage and disadvantage are spoken,
 * not drawn; the breakdown lists them. `children` are rows of the options column.
 */
export function RollPanelControls({
  label,
  mode,
  start,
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
  cleared,
  children,
}: {
  label: string;
  mode: Mode;
  start: Mode;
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
  /** Changes when a logged roll clears the options, so the bonus die row starts unticked again. */
  cleared: number;
  children?: ReactNode;
}) {
  const { error } = parseExtraDie(extra);
  const adds = useContext(RollOptionsAdds) ?? { title: "Adds", rows: null, on: 0 };
  const on = adds.on - Number(mode !== start);
  return (
    <>
      <OptionsColumn
        title="Roll mode"
        figure={
          mode === "normal" ? (
            <span className="font-semibold text-muted">Normal</span>
          ) : (
            <RollEffectBadge mode={mode} conditional={false} large />
          )
        }
      >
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
        {mode !== start && (
          <span className="text-label text-muted">
            Changed from {MODES.find(({ value }) => value === start)?.label.toLowerCase()} ·{" "}
            <button
              type="button"
              onClick={() => pick(start)}
              className="cursor-pointer text-accent-text underline"
            >
              Reset
            </button>
          </span>
        )}
        <span id={sources} className="sr-only">
          {names.join("; ")}
        </span>
      </OptionsColumn>
      <OptionsColumn title={adds.title} on={on}>
        {children}
        {conditional.map((entry) => (
          <OptionRow
            key={optionKey(entry)}
            pressed={ticked.has(optionKey(entry))}
            onToggle={(next) => toggle(optionKey(entry), next)}
            name={entry.source}
            condition={entry.condition}
            value={doing(entry)}
            label={`${entry.source}: ${doing(entry)} ${entry.condition}`}
          />
        ))}
        {held !== null && (
          <OptionRow
            pressed={inspired}
            onToggle={inspire}
            name="Bardic Inspiration"
            label={`Bardic Inspiration d${held}`}
            value={`d${held}`}
          />
        )}
        {adds.rows}
        <BonusDieRow
          key={cleared}
          label={label}
          value={extra}
          onChange={setExtra}
          error={error}
          describedBy={extraError}
        />
        <span id={extraError} className="sr-only">
          {error}
        </span>
      </OptionsColumn>
    </>
  );
}
