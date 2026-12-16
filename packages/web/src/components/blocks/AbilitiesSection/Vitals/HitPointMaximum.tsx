import {
  type CharacterDerived,
  type CharacterRecord,
  type CharacterState,
  characterDerivedSchema,
  deathSaveStatus,
  derivedValue,
  type HitPointMaximumReduction,
  hitPointMaximumUnder,
  maximumBeforeReduction,
  maximumReducedState,
} from "@dnd/character";
import { X } from "lucide-react";
import { useContext } from "react";
import { z } from "zod";
import { useAnnouncedStateWrite } from "../../../../hooks/useAnnouncedStateWrite.ts";
import { BREAKDOWN_WIDTH, COLUMNS, OVERRIDE_FOOTER } from "../../../../lib/breakdownStyles.ts";
import { Announcer } from "../../../Announcer.tsx";
import { Field } from "../../../Field/Field.tsx";
import { OptionsColumn } from "../../../OptionsColumn.tsx";
import { SaveOverride } from "../../../overrideContext.ts";
import { Popover } from "../../../Popover.tsx";
import { OverrideField } from "../../OverrideField.tsx";
import { HitPointTermList } from "./HitPointTermList.tsx";
import { count, parseCount, WHOLE } from "./hitPointFields.ts";
import { ReductionColumn } from "./ReductionColumn.tsx";
import { SwatchTitle } from "./SwatchTitle.tsx";

const { shape } = characterDerivedSchema;

const lasting = ({ clearsOnLongRest }: HitPointMaximumReduction) =>
  clearsOnLongRest ? "until a long rest" : "past a long rest";

/**
 * The hit point maximum, behind a breakdown in three columns: the Maximum and its terms, the
 * Reduction with whether it lasts past a long rest, and Temporary hit points. Where the page saves
 * overrides, a footer holds the maximum's. A click holds it open, with Close. A held feature that
 * keeps the maximum from being reduced is named in place of the reduction's field. The Maximum
 * column reads the maximum before the reduction, which the override replaces. Each change is one
 * state write, made against the state every earlier write left, and announced; a field outlines a
 * write that failed and keeps its text. The fields read the state and the definition, which take
 * a write at once, so none shows a stale value while the derived block reloads.
 */
export function HitPointMaximum({
  character,
  derived,
  state,
}: {
  character: CharacterRecord;
  derived: CharacterDerived;
  state: CharacterState;
}) {
  const replace = useAnnouncedStateWrite(character.id);
  const saveOverride = useContext(SaveOverride);
  const { definition } = character;
  const before = maximumBeforeReduction(definition, derived);
  const unreduced = derivedValue(before);
  const held = state.hitPointMaximumReduction;
  const keptBy = derived.hitPointMaximumKeptBy;
  const { temporary } = state.hitPoints;
  const value = derived.hitPointMaximum;
  // The override replaces the maximum before the reduction, so that is what it is marked over.
  const shown = value.manual === null ? value : { ...value, computed: before.computed };
  const dead = deathSaveStatus(derived, state) === "dead";
  const holds = saveOverride
    ? "Breakdown, temporary hit points, reduction and override"
    : "Breakdown, temporary hit points and reduction";

  /** `change` runs when the write starts; where it returns nothing, nothing is written. */
  async function save(
    change: (latest: CharacterState) => { after: CharacterState; text: string } | undefined,
  ) {
    let said: string | undefined;
    await replace.mutateAsync((latest) => {
      const changed = change(latest);
      said = changed?.text;
      return changed?.after ?? latest;
    });
    if (said) replace.announce(said);
  }

  /**
   * `change` takes the reduction held when the write starts and gives the one to hold, or
   * `undefined` to write nothing.
   */
  function reduce(
    change: (held: HitPointMaximumReduction | null) => HitPointMaximumReduction | null | undefined,
  ) {
    return save((latest) => {
      const reduction = change(latest.hitPointMaximumReduction);
      if (reduction === undefined) return undefined;
      const after = maximumReducedState(definition, derived, latest, reduction);
      const maximum = hitPointMaximumUnder(definition, derived, reduction);
      const said = reduction
        ? `Maximum reduced by ${reduction.amount}, ${lasting(reduction)}.`
        : "Reduction cleared.";
      return { after, text: `${said} ${after.hitPoints.current ?? maximum} hit points.` };
    });
  }

  return (
    <>
      <Popover
        trigger={
          <Field mode="read" label="Hit point maximum" labelHidden value={shown} format={String} />
        }
        triggerLabel={`Hit point maximum ${derivedValue(shown)}${
          shown.manual === null ? "" : `, overridden from ${shown.computed}`
        }`}
        title={holds}
        label="Hit point maximum breakdown"
        wide
        breakdown
        holdSide
      >
        {({ pinned, close }) => (
          <div className={`flex flex-col ${BREAKDOWN_WIDTH[3]}`}>
            <div className={COLUMNS}>
              <OptionsColumn
                title="Maximum"
                figure={<span className="font-bold text-number">{unreduced}</span>}
              >
                {before.manual !== null ? (
                  <p className="text-muted">
                    Computed value was <s>{before.computed}</s>
                  </p>
                ) : (
                  (before.terms ?? []).length > 0 && <HitPointTermList terms={before.terms ?? []} />
                )}
              </OptionsColumn>
              <ReductionColumn
                held={held}
                keptBy={keptBy}
                unreduced={unreduced}
                leaves={hitPointMaximumUnder(definition, derived, held)}
                reduce={reduce}
              />
              <OptionsColumn
                title={<SwatchTitle label="Temporary" swatch="var(--color-temporary)" />}
                figure={
                  <span className="flex items-center gap-2">
                    <span className="font-bold text-number">
                      {temporary === 0 ? 0 : `+${temporary}`}
                    </span>
                    {pinned && (
                      <button
                        type="button"
                        aria-label="Close"
                        onClick={close}
                        className="flex size-5 items-center justify-center text-muted"
                      >
                        <X size={12} aria-hidden="true" />
                      </button>
                    )}
                  </span>
                }
              >
                <div className="flex items-center justify-between gap-4">
                  <span aria-hidden="true" className="text-muted">
                    Hit points
                  </span>
                  <Field
                    mode="edit"
                    label="Temporary hit points"
                    labelHidden
                    current={temporary}
                    format={count}
                    parse={parseCount}
                    schema={z.int(WHOLE).refine((amount) => amount === 0 || !dead, {
                      error: `${character.name} is dead, so temporary hit points cannot be granted.`,
                    })}
                    inputMode="numeric"
                    placeholder="0"
                    inputClassName="w-16 py-0.5 text-right"
                    onSave={(next: number) =>
                      save((latest) => ({
                        after: { ...latest, hitPoints: { ...latest.hitPoints, temporary: next } },
                        text:
                          next === 0
                            ? "Temporary hit points cleared."
                            : `${next} temporary hit points.`,
                      }))
                    }
                  />
                </div>
              </OptionsColumn>
            </div>
            {saveOverride && (
              <div className={OVERRIDE_FOOTER}>
                <OverrideField
                  name="Hit point maximum"
                  label="Maximum override"
                  value={before}
                  overrideKey="hitPointMaximum"
                  schema={shape.hitPointMaximum.shape.computed}
                />
              </div>
            )}
          </div>
        )}
      </Popover>
      <Announcer announced={replace.announced} />
    </>
  );
}
