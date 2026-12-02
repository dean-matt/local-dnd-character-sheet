import { type BeastShape, beastCompanionEntries, beastCompanionHitPoints } from "@dnd/catalog";
import {
  type CharacterDerived,
  type CharacterRecord,
  derivedValue,
  featureKey,
} from "@dnd/character";
import { useRef, useState } from "react";
import { useMonsterRow } from "../../../../hooks/useMonsterRow.ts";
import { useUpdateCharacterDefinition } from "../../../../hooks/useUpdateCharacterDefinition.ts";
import { withFeatureChoice } from "../../../../lib/featureChoices.ts";
import { BeastDialog } from "../../../BeastDialog.tsx";
import { Card } from "../../../Card.tsx";
import { MonsterRow } from "../../../MonsterRow.tsx";
import { RulesEntries } from "../../../RulesEntries/RulesEntries.tsx";
import { RollingCreature } from "../../../rollerContext.ts";
import { CompanionHitPoints } from "./CompanionHitPoints.tsx";
import { featureHitPoints } from "./featureHitPoints.ts";

/**
 * The beast a feature lets the player pick, as Ranger's Companion (PHB) does: a dialog over the
 * catalog beasts within its limits, the pick saved with the feature's choices, then the beast's
 * stat block with the proficiency bonus added and its hit points raised to the feature's minimum,
 * and its current hit points with Damage and Heal. Its stat block's rolls are logged under its name.
 */
export function BeastCompanionCard({
  character,
  derived,
  companion,
}: {
  character: CharacterRecord;
  derived: CharacterDerived;
  companion: CharacterDerived["beastCompanions"][number];
}) {
  const { feature, maxCr, maxSize, minimumHitPoints } = companion;
  const update = useUpdateCharacterDefinition(character.id);
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const picked = character.definition.featureChoices.find(
    (choice) => featureKey(choice.feature) === featureKey(feature),
  )?.options[0];
  const monster = useMonsterRow(picked ?? null);

  function close() {
    update.reset();
    setOpen(false);
    opener.current?.focus();
  }

  function choose(beast: BeastShape) {
    const ref = { name: beast.name, source: beast.source };
    update.mutate(
      (latest) => ({
        ...latest,
        featureChoices: withFeatureChoice(latest.featureChoices, feature, [ref]),
      }),
      { onSuccess: close },
    );
  }

  return (
    <Card
      title={picked?.name ?? feature.name}
      action={
        <button
          ref={opener}
          type="button"
          aria-label={`${picked ? "Change" : "Choose"} the ${feature.name} beast`}
          onClick={() => setOpen(true)}
          className="font-semibold text-label hover:underline"
        >
          {picked ? "Change" : "Choose"}
        </button>
      }
    >
      {picked ? (
        <MonsterRow
          name={picked.name}
          monster={monster}
          body={(row) => (
            <>
              <CompanionHitPoints
                characterId={character.id}
                {...featureHitPoints(
                  derived,
                  feature,
                  picked,
                  beastCompanionHitPoints(row.json, derivedValue(minimumHitPoints)),
                )}
              />
              <RollingCreature value={picked.name}>
                <RulesEntries
                  entries={beastCompanionEntries(row.json, {
                    proficiencyBonus: derivedValue(derived.proficiencyBonus),
                    minimumHitPoints: derivedValue(minimumHitPoints),
                  })}
                />
              </RollingCreature>
            </>
          )}
        />
      ) : (
        <p className="text-muted">Choose the beast {feature.name} grants.</p>
      )}
      {open && (
        <BeastDialog
          title={feature.name}
          confirm="Choose"
          edition={character.definition.edition}
          limits={{ maxCr, maxSize, swim: true, fly: true }}
          busy={update.isPending}
          error={update.error ? `The beast was not saved: ${update.error.message}` : undefined}
          onChoose={choose}
          onClose={close}
        />
      )}
    </Card>
  );
}
