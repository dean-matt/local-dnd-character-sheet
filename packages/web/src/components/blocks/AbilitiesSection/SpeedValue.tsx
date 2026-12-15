import {
  type CharacterDefinition,
  type CharacterDerived,
  characterDerivedSchema,
  type Derived,
  derivedValue,
  encumberedSpeed,
  proneMovement,
} from "@dnd/character";
import { type ContextType, useContext } from "react";
import { useCharacterState } from "../../../hooks/useCharacterState.ts";
import { BREAKDOWN_WIDTH, OVERRIDE_FOOTER } from "../../../lib/breakdownStyles.ts";
import { capitalize } from "../../../lib/capitalize.ts";
import { Field } from "../../Field/Field.tsx";
import { OptionsColumn } from "../../OptionsColumn.tsx";
import { OverrideMark } from "../../OverrideMark.tsx";
import { SaveOverride } from "../../overrideContext.ts";
import { Popover } from "../../Popover.tsx";
import { TermList } from "../../TermList.tsx";

type Speed = CharacterDerived["speed"]["computed"];

const MODES = ["walk", "burrow", "climb", "fly", "swim"] as const;
type Mode = (typeof MODES)[number];

const MODE_SCHEMA = characterDerivedSchema.shape.speed.shape.computed.shape;

const feet = (value: number | undefined) => (value === undefined ? "none" : `${value} ft.`);

const speedText = (speed: Speed) =>
  MODES.flatMap((mode) => {
    const value = speed[mode];
    if (value === undefined) return [];
    return mode === "walk" ? [feet(value)] : [`${mode} ${feet(value)}`];
  }).join(", ");

/**
 * One mode of the speed as a derived number of its own. The block holds one manual object
 * for every mode, so a mode counts as overridden only where it differs from its computed
 * value; typing that value back clears the mode's key rather than pinning it unmarked. A
 * mode a whole-speed override leaves out reads as its computed value.
 */
function modeOf(speed: Derived<Speed>, mode: Mode): Derived<number | undefined> {
  const computed = speed.computed[mode];
  const manual = speed.manual?.[mode];
  return { computed, manual: manual === undefined || manual === computed ? null : manual };
}

/** A field per movement mode, side by side, each editing that mode's stored speed. */
function SpeedOverrides({
  speed,
  save,
}: {
  speed: Derived<Speed>;
  save: NonNullable<ContextType<typeof SaveOverride>>;
}) {
  return (
    <div className={OVERRIDE_FOOTER}>
      <span className="text-label text-muted">Override, in feet</span>
      <div className="grid grid-cols-5 gap-1.5">
        {MODES.map((mode) => (
          <div key={mode} className="flex min-w-0 flex-col gap-0.5">
            <span aria-hidden="true" className="text-label text-muted">
              {capitalize(mode)}
            </span>
            <Field
              mode="edit"
              label={`${capitalize(mode)} speed override`}
              labelHidden
              value={modeOf(speed, mode)}
              format={(value) => (value === undefined ? "" : String(value))}
              parse={(raw) => (/^\d+$/.test(raw.trim()) ? Number(raw.trim()) : Number.NaN)}
              schema={MODE_SCHEMA[mode]}
              inputClassName="w-full py-0.5 text-right"
              onSave={(next: number | undefined | null) =>
                save(`speed.${mode}`, next === speed.computed[mode] ? null : (next ?? null))
              }
            />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * The walking speed's terms before any condition: its own, or for an override the stored speed,
 * so that with the load taken off the rows add up to the figure shown.
 */
function walkingTerms(speed: Derived<Speed>, reduction: { label: string; value: number }[]) {
  const manual = modeOf(speed, "walk").manual;
  if (manual === null) return [...(speed.terms ?? []), ...reduction];
  return reduction.length > 0 && manual !== undefined
    ? [{ label: "Override", value: manual }, ...reduction]
    : [];
}

/**
 * The walking speed on the Combat tile, any other mode beneath it, and a breakdown that
 * overrides each mode under its own key, such as `speed.fly`. A mode no race grants, such
 * as burrowing, takes an override too.
 *
 * Each speed shown has the encumbrance reduction and classic exhaustion applied on top of any
 * override, and the breakdown names the rule. While Prone, it names what standing up and
 * crawling cost at the walking speed shown. An override is marked against the computed speed under the same
 * load. Each override field edits the speed before the load, the value the definition stores.
 * A speed `from` a form names the character's own beneath its terms and offers no override.
 */
export function SpeedValue({
  characterId,
  definition,
  derived,
  from,
}: {
  characterId: string;
  definition: CharacterDefinition;
  derived: CharacterDerived;
  from?: { form: string; own: CharacterDerived["speed"] } | undefined;
}) {
  const context = useContext(SaveOverride);
  // A form's speed is none of the character's, so no override of it saves.
  const save = from ? null : context;
  const speed = derived.speed;
  const state = useCharacterState(characterId).data?.state;
  const exhaustion = state?.exhaustion ?? 0;
  const loaded = encumberedSpeed(definition, derived, derived.carriedWeight, exhaustion);
  const loadedComputed = encumberedSpeed(
    definition,
    { ...derived, speed: { ...speed, manual: null } },
    derived.carriedWeight,
    exhaustion,
  ).speed;
  const shown = (mode: Mode): Derived<number | undefined> => ({
    computed: loadedComputed[mode],
    manual: modeOf(speed, mode).manual === null ? null : loaded.speed[mode],
  });
  const walk = shown("walk");
  const prone = proneMovement(derivedValue(walk) ?? 0, state?.conditions);
  const trigger = (
    <Field mode="read" label="" labelHidden value={walk} format={(value) => String(value)} />
  );
  const overridden = MODES.some((mode) => modeOf(speed, mode).manual !== null);
  const reduction = loaded.reductionBreakdown.terms.map(({ label, value }) => ({
    label,
    value: -value,
  }));
  const terms = [...walkingTerms(speed, reduction), ...prone];
  const extraModes = MODES.filter(
    (mode) => mode !== "walk" && derivedValue(modeOf(speed, mode)) !== undefined,
  );
  return (
    <>
      {terms.length === 0 && !overridden && save === null && !loaded.exhaustion ? (
        trigger
      ) : (
        <Popover
          trigger={trigger}
          triggerLabel={`Speed ${derivedValue(walk)}${
            walk.manual === null ? "" : `, overridden from ${walk.computed}`
          }`}
          label="Speed breakdown"
          wide
        >
          <div className={`flex flex-col ${BREAKDOWN_WIDTH[1]}`}>
            <OptionsColumn
              title="Walking speed"
              figure={<span className="font-bold text-number">{feet(derivedValue(walk))}</span>}
            >
              {walk.manual !== null && (
                <p className="text-muted">
                  Computed value was <s>{feet(walk.computed)}</s>
                </p>
              )}
              {terms.length > 0 && <TermList terms={terms} />}
              {loaded.exhaustion && <p>{loaded.exhaustion}</p>}
              {from && (
                <p className="text-muted">
                  Own {speedText(derivedValue(from.own))}, back when {from.form} ends.
                </p>
              )}
            </OptionsColumn>
            {save !== null && <SpeedOverrides speed={speed} save={save} />}
          </div>
        </Popover>
      )}
      {extraModes.map((mode) => {
        const value = shown(mode);
        return (
          <span key={mode} className="font-normal text-label text-muted">
            {mode} {derivedValue(value)} ft.
            {value.manual !== null && <OverrideMark computed={feet(value.computed)} />}
          </span>
        );
      })}
    </>
  );
}
