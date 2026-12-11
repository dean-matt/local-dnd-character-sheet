import { netRollEffect, type RollEffectEntry, type RollOption } from "@dnd/character";
import { type ComponentProps, type ReactNode, useContext, useId, useState } from "react";
import { createPortal } from "react-dom";
import { useCharacterState } from "../hooks/useCharacterState.ts";
import { useOptionCount } from "../hooks/useOptionCount.ts";
import { useReplaceCharacterState } from "../hooks/useReplaceCharacterState.ts";
import { useRollingFor } from "../hooks/useRollingFor.ts";
import { parseExtraDie } from "../lib/extraDie.ts";
import { MODES, type Mode } from "../lib/rollModes.ts";
import { optionKey, withTerms } from "../lib/rollOption.ts";
import { DiceOptions } from "./DiceOptions.tsx";
import { ExtraDieInput } from "./ExtraDieInput.tsx";
import { RollBonusButton } from "./RollBonusButton.tsx";
import { RollFace } from "./RollFace.tsx";
import { RollPanelControls } from "./RollPanelControls.tsx";
import { RollOptionsSlot } from "./rollOptionsContext.ts";

/** The net of the effects that hold. */
function offered(effects: readonly RollEffectEntry[]): Mode {
  const net = netRollEffect(effects);
  return net && net.mode !== "cancel" ? net.mode : "normal";
}

/**
 * A roll button with the mode it rolls in: the net of the advantage and disadvantage on it to
 * start, changed by the player, and a die the player names to add or subtract, such as +1d4 for
 * Bless or -1d4 for Bane. An effect with a condition, and each of `options`, is a checkbox the
 * player ticks where the condition holds: a ticked effect joins the net, and a ticked option
 * adds its bonus as a term, or its dice as a rider die. A logged roll unticks them, since a
 * condition holds roll by roll.
 * A held Bardic Inspiration die is offered as a checkbox, unticked again when the held die
 * changes. A logged roll that adds it clears it in one state write.
 * The sources of every effect, a conditional one included, are spoken with the control.
 * `children` sit between the mode and the button.
 * On a row with a Roll options popover the button shows the bonus and the mode, on `badgeSide`,
 * and every control moves into the popover as a toggle, counted there while it is on.
 */
export function ModeRoll({
  effects = [],
  options = [],
  modeLabel,
  badgeSide,
  children,
  ...roll
}: Omit<ComponentProps<typeof RollBonusButton>, "mode"> & {
  effects?: readonly RollEffectEntry[];
  options?: readonly RollOption[];
  /** What the mode control names, where the roll's label changes under it. */
  modeLabel?: string;
  badgeSide?: ComponentProps<typeof RollFace>["badgeSide"];
  children?: ReactNode;
}) {
  const characterId = useRollingFor();
  const sources = useId();
  const extraError = useId();
  const slot = useContext(RollOptionsSlot);
  const label = modeLabel ?? roll.label;
  const state = useRollState(characterId, effects, options, roll);
  useOptionCount(`roll:${label}`, state.on);
  const face = slot && <RollFace {...state} badgeSide={badgeSide} />;
  if (characterId === null)
    return face && <span className="inline-flex items-center gap-1">{face}</span>;
  const button = (
    <RollBonusButton
      {...roll}
      bonus={state.bonus}
      terms={withTerms(roll.terms, state.flat)}
      rider={state.rider}
      mode={state.mode}
      extra={state.extra}
      inspiration={state.inspiration}
      face={face}
      offer={state.badge ? null : state.offer}
      onRolled={(hit, logged, rolled) => {
        roll.onRolled?.(hit, logged, rolled);
        if (logged) state.clear(slot !== null);
      }}
    />
  );
  if (slot)
    return (
      <>
        {button}
        {slot.panel &&
          createPortal(
            <RollPanelControls {...state} label={label} sources={sources} extraError={extraError}>
              {children}
            </RollPanelControls>,
            slot.panel,
          )}
      </>
    );
  const riders = state.conditional.filter((entry) => "dice" in entry && entry.dice !== undefined);
  const { error } = parseExtraDie(state.extra);
  return (
    <span className="flex items-center gap-0.5">
      <select
        aria-label={`${label} mode`}
        aria-describedby={state.names.length > 0 ? sources : undefined}
        value={state.mode}
        onChange={(event) => state.pick(event.target.value as Mode)}
        className="min-h-6 min-w-0 rounded-control border border-border bg-surface text-label"
      >
        {MODES.map(({ value, text, label }) => (
          <option key={value} value={value} aria-label={label}>
            {text}
          </option>
        ))}
      </select>
      <span id={sources} className="sr-only">
        {state.names.join("; ")}
      </span>
      {children}
      <ExtraDieInput
        label={label}
        value={state.extra}
        onChange={state.setExtra}
        error={error}
        describedBy={extraError}
      />
      <span id={extraError} className="sr-only">
        {error}
      </span>
      {state.held !== null && (
        <label className="flex items-center gap-1 text-label">
          <input
            type="checkbox"
            checked={state.inspired}
            onChange={(event) => state.inspire(event.target.checked)}
          />
          Bardic Inspiration d{state.held}
        </label>
      )}
      <DiceOptions
        riders={state.conditional}
        ticked={state.ticked}
        toggle={state.toggle}
        label={`${label} ${riders.length === state.conditional.length ? "dice " : ""}options`}
      />
      {button}
    </span>
  );
}

/**
 * What a roll's options make of it: the mode, the options ticked, the extra die and the
 * Bardic Inspiration taken, with the bonus and dice they come to. `clear` unticks them after a
 * logged roll, and with `reset` also clears the extra die and returns the mode to its start.
 */
function useRollState(
  characterId: string | null,
  effects: readonly RollEffectEntry[],
  options: readonly RollOption[],
  roll: { bonus: number; rider?: string },
) {
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const conditional = [...effects.filter(({ condition }) => condition !== undefined), ...options];
  const holds = (entry: RollEffectEntry | RollOption) =>
    entry.condition === undefined || ticked.has(optionKey(entry));
  const start = offered(effects.filter(holds));
  const added = options.filter(holds);
  const flat = added.flatMap(({ source, value }) =>
    value === undefined ? [] : [{ source, value }],
  );
  const dice = added.flatMap((option) => (option.dice === undefined ? [] : [`+${option.dice}`]));
  const [extra, setExtra] = useState("");
  const [cleared, setCleared] = useState(0);
  const held = useCharacterState(characterId ?? "").data?.state.bardicInspiration ?? null;
  const replace = useReplaceCharacterState(characterId ?? "");
  const [inspired, inspire] = useState(false);
  const [seen, setSeen] = useState(held);
  if (seen !== held) {
    setSeen(held);
    inspire(false);
  }
  const inspiration = inspired && held !== null ? held : undefined;
  const [chosen, setChosen] = useState<{ start: Mode; mode: Mode }>({ start, mode: start });
  const mode = chosen.start === start ? chosen.mode : start;
  const net = netRollEffect(effects.filter(holds));
  return {
    ticked,
    conditional,
    flat,
    extra,
    setExtra,
    held,
    inspired,
    inspire,
    inspiration,
    mode,
    start,
    cleared,
    pick: (next: Mode) => setChosen({ start, mode: next }),
    toggle: (key: string, on: boolean) => {
      const next = new Set(ticked);
      if (on) next.add(key);
      else next.delete(key);
      setTicked(next);
    },
    names: effects.map(
      ({ source, mode: effect, condition }) =>
        `${source}: ${effect}${condition ? ` ${condition}` : ""}`,
    ),
    bonus: flat.reduce((sum, { value }) => sum + value, roll.bonus),
    rider: `${roll.rider ?? ""}${dice.join("")}`,
    dice: `${roll.rider ?? ""}${dice.join("")}${parseExtraDie(extra).notation}${inspiration === undefined ? "" : `+1d${inspiration}`}`,
    badge: mode !== "normal" ? mode : net?.mode === "cancel" ? ("cancel" as const) : null,
    offer: effects.some((effect) => !holds(effect)) ? (netRollEffect(effects)?.mode ?? null) : null,
    on:
      ticked.size +
      Number(extra !== "") +
      Number(inspiration !== undefined) +
      Number(mode !== start),
    clear: (reset: boolean) => {
      if (ticked.size > 0) setTicked(new Set());
      if (reset) {
        setExtra("");
        setCleared((now) => now + 1);
        setChosen({ start, mode: start });
      }
      if (inspiration === undefined) return;
      inspire(false);
      replace.mutate((latest) => ({ ...latest, bardicInspiration: null }));
    },
  };
}
