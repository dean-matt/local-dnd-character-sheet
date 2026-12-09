import type { FeatureGroup, LimitedUses } from "@dnd/catalog";
import {
  type CharacterDerived,
  type CharacterRecord,
  effectEnded,
  effectRoundsLeft,
  effectRunning,
  effectStarted,
} from "@dnd/character";
import { Play, X } from "lucide-react";
import { useAnnouncedStateWrite } from "../../../hooks/useAnnouncedStateWrite.ts";
import { useCharacterState } from "../../../hooks/useCharacterState.ts";
import { useFeatureRestore } from "../../../hooks/useFeatureRestore.ts";
import { featureResource } from "../../../lib/featureResource.ts";
import { Announcer } from "../../Announcer.tsx";
import { PoolButton } from "../../PoolButton.tsx";
import { RestoreResults } from "../../RestoreResults.tsx";
import { RoundsLeft } from "./RoundsLeft.tsx";

/**
 * Starts and ends a feature's effect, each one announced state write. A start spends what a
 * Use of the feature spends and gives what a use restores, and refuses where that is spent out
 * or the armor worn ends the effect; an end restores nothing. A restore per choice is left to
 * the spend, which holds the choice. `endOnly` leaves the start to a Use beside it, which starts
 * the effect as it spends, so the control shows only while the effect runs.
 */
export function FeatureEffect({
  character,
  derived,
  startable,
  uses,
  group,
  endOnly = false,
}: {
  character: CharacterRecord;
  derived: CharacterDerived;
  startable: CharacterDerived["startableFeatures"][number];
  uses: LimitedUses | undefined;
  group: Pick<FeatureGroup, "class">;
  endOnly?: boolean;
}) {
  const state = useCharacterState(character.id);
  const replace = useAnnouncedStateWrite(character.id);
  const { restore, entry } = useFeatureRestore(character.id);
  if (!state.isSuccess) return null;

  const { name, source } = startable;
  const stored = state.data.state;
  const running = effectRunning(stored, startable);
  if (endOnly && !running) return null;
  const resource = featureResource(
    derived,
    stored,
    character.definition.edition,
    { name, source, uses },
    group,
  );
  const left =
    startable.rounds === undefined ? null : effectRoundsLeft(stored, startable, startable.rounds);
  const starting = {
    ...derived,
    featureRestores: derived.featureRestores.filter(({ per }) => !per),
  };
  const entering = entry(running ? undefined : starting, { name, source });
  const blocked = running ? null : (startable.blockedBy ?? resource?.blocked ?? null);

  return (
    <>
      <RestoreResults name={name} entry={entering} />
      <PoolButton
        icon={running ? X : Play}
        label={running ? `End ${name}` : `Start ${name}`}
        tooltip={running ? "End" : (blocked ?? "Start")}
        disabled={replace.writing || blocked !== null || entering.waiting}
        on={running}
        onPress={async () => {
          if (running) {
            await replace.write(effectEnded(stored, startable), `${name} ended.`);
            return;
          }
          const restored = restore(
            starting,
            { name, source },
            resource ? resource.spend(stored) : stored,
          );
          const text = [`${name} started.`, ...restored.text.map((part) => `${part}.`)].join(" ");
          if (await replace.write(effectStarted(restored.state, startable), text)) restored.log();
        }}
      />
      {running && <RoundsLeft rounds={left} />}
      {replace.error && (
        <span role="alert" className="text-error text-row">
          {name} was not changed: {replace.error.message}
        </span>
      )}
      <Announcer announced={replace.announced} />
    </>
  );
}
