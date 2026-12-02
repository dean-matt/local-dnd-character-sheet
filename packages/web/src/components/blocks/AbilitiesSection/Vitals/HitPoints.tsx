import {
  type CharacterDerived,
  type CharacterRecord,
  type CharacterState,
  countedForm,
  derivedValue,
  hitPointMaximumUnder,
} from "@dnd/character";
import { Card } from "../../../Card.tsx";
import { HitPointChange } from "./HitPointChange.tsx";
import { HitPointMaximum } from "./HitPointMaximum.tsx";
import { HitPointRing } from "./HitPointRing.tsx";

/**
 * Current and temporary hit points over the maximum in a ring, the maximum's breakdown setting
 * temporary hit points and the reduction, and beside the ring the controls that apply damage
 * and healing. While a form's hit points are counted, by `countedForm`, the ring shows the form's, which
 * damage and healing land on, and a line beneath the ring names the character's own over the breakdown.
 */
export function HitPoints({
  character,
  derived,
  state,
}: {
  character: CharacterRecord;
  derived: CharacterDerived;
  state: CharacterState;
}) {
  const maximum = derivedValue(derived.hitPointMaximum);
  const current = state.hitPoints.current ?? maximum;
  const { temporary } = state.hitPoints;
  const counted = countedForm(state);
  const form = counted && { name: counted.form.name, ...counted.hitPoints };
  const shown = form?.current ?? current;

  return (
    <Card title="Hit Points">
      <div className="flex items-center gap-4">
        <div className="flex w-28 flex-none flex-col items-center gap-1 sm:w-33">
          <HitPointRing
            current={shown}
            temporary={temporary}
            maximum={form?.maximum ?? maximum}
            unreduced={form?.maximum ?? hitPointMaximumUnder(character.definition, derived, null)}
            form={form?.name}
          >
            <span
              aria-hidden="true"
              title={temporary > 0 ? `${shown} plus ${temporary} temporary` : undefined}
              className={`font-bold text-[26px] leading-none ${temporary > 0 ? "text-temporary" : ""}`}
            >
              {shown + temporary}
            </span>
            <span className="text-muted text-title">
              <span aria-hidden="true">/ </span>
              {form ? (
                <span aria-hidden="true">{form.maximum}</span>
              ) : (
                <HitPointMaximum character={character} derived={derived} state={state} />
              )}
            </span>
          </HitPointRing>
          {form && (
            <div className="flex flex-col items-center text-center text-muted text-row">
              <span>{form.name}'s hit points</span>
              <span className="flex items-center gap-1 whitespace-nowrap">
                Own: {current} /
                <HitPointMaximum character={character} derived={derived} state={state} />
              </span>
            </div>
          )}
        </div>
        <div className="min-w-0">
          <HitPointChange character={character} derived={derived} state={state} />
        </div>
      </div>
    </Card>
  );
}
