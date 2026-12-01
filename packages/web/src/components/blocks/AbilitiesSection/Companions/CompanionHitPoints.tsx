import {
  type CharacterDerived,
  type ContentRef,
  companionHitPoints,
  type FeatureKey,
  featureKey,
  withCompanionHitPoints,
} from "@dnd/character";
import { useState } from "react";
import { useAnnouncedStateWrite } from "../../../../hooks/useAnnouncedStateWrite.ts";
import { useCharacterState } from "../../../../hooks/useCharacterState.ts";
import { Announcer } from "../../../Announcer.tsx";
import { InputField } from "../../../InputField.tsx";
import { BUTTON, parseAmount } from "../hitPointAmount.ts";

/**
 * A companion's current hit points beside its maximum, with an amount and Damage and Heal, each
 * one state write announced once it lands. Nothing shows until state loads.
 */
export function CompanionHitPoints({
  characterId,
  derived,
  feature,
  creature,
  maximum,
}: {
  characterId: string;
  derived: CharacterDerived;
  feature: FeatureKey;
  creature: ContentRef;
  maximum: number;
}) {
  const state = useCharacterState(characterId);
  const replace = useAnnouncedStateWrite(characterId);
  const [typed, setTyped] = useState("");
  const [invalid, setInvalid] = useState<string>();
  if (!state.isSuccess) return null;

  const { name } = creature;
  const companion = { key: featureKey(feature), creature };
  const current = companionHitPoints(state.data.state, companion, maximum);

  async function apply(sign: 1 | -1) {
    if (replace.writing) return;
    const parsed = parseAmount(typed);
    if ("error" in parsed) {
      setInvalid(parsed.error);
      return;
    }
    const keys = new Set(
      [...derived.companions, ...derived.beastCompanions].map((held) => featureKey(held.feature)),
    );
    let next = current;
    const landed = await replace.write(
      (latest) => {
        next = Math.min(
          Math.max(companionHitPoints(latest, companion, maximum) + sign * parsed.amount, 0),
          maximum,
        );
        return withCompanionHitPoints(latest, keys, companion, next, maximum);
      },
      () => `${name}: ${next} hit points.`,
    );
    if (landed) setTyped("");
  }

  return (
    <div className="mb-1.5 flex flex-col">
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-semibold text-row">{`${current} / ${maximum} hit points`}</p>
        <InputField
          label={`${name} hit point amount`}
          labelHidden
          type="number"
          inputMode="numeric"
          min={1}
          step={1}
          placeholder="0"
          value={typed}
          error={invalid}
          onChange={(event) => {
            setTyped(event.target.value);
            setInvalid(undefined);
          }}
          className="w-16"
        />
        <button
          type="button"
          aria-label={`Damage ${name}`}
          aria-disabled={replace.writing}
          onClick={() => apply(-1)}
          className={`${BUTTON} border-accent text-accent-text`}
        >
          <span aria-hidden="true">− </span>Damage
        </button>
        <button
          type="button"
          aria-label={`Heal ${name}`}
          aria-disabled={replace.writing}
          onClick={() => apply(1)}
          className={`${BUTTON} border-positive text-positive`}
        >
          <span aria-hidden="true">+ </span>Heal
        </button>
      </div>
      {replace.error && (
        <p role="alert" className="mt-1 text-error text-row">
          Hit points were not changed: {replace.error.message}
        </p>
      )}
      <Announcer announced={replace.announced} />
    </div>
  );
}
