import { type CharacterDefinition, entryKey, featureKey } from "@dnd/character";
import { useId } from "react";
import { useHomebrewNames } from "../../../hooks/useHomebrewNames.ts";
import { grantTitle } from "../../../lib/improvementGrants.ts";
import { subclassLabel, subclassRef } from "../../../lib/subclassItems.ts";
import { FeatureOfferingField } from "../../FeatureOfferingField.tsx";
import { FeaturePicksField } from "../../FeaturePicksField.tsx";
import { FormField } from "../../FormField.tsx";
import { ImprovementField } from "../../ImprovementField.tsx";
import { Select } from "../../Select.tsx";
import { LevelUpOptions } from "./LevelUpOptions.tsx";
import { LevelUpSpells } from "./LevelUpSpells.tsx";
import type { useLevelUpPlan } from "./useLevelUpPlan.ts";

const UNCHOSEN = "Choose one";

export interface LevelUpPicksProps {
  characterId: string;
  edition: CharacterDefinition["edition"];
  plan: ReturnType<typeof useLevelUpPlan>;
}

/**
 * The picks a level asks for once its class is set: a subclass at the class's subclass
 * level, an improvement, each option a feature offers, each proficiency or language a
 * feature lets the player choose, the optional features, cantrips and
 * spells the level adds.
 */
export function LevelUpPicks({ characterId, edition, plan }: LevelUpPicksProps) {
  const names = useHomebrewNames();
  const improvementId = useId();
  const { target, level, grant, candidate } = plan;
  return (
    <>
      {target.asksSubclass && (
        <FormField label={`${target.name} subclass`}>
          {(control) => (
            <Select
              {...control}
              options={target.subclasses.map((each) => ({
                value: entryKey(subclassRef(each)),
                label: subclassLabel(each),
              }))}
              value={level.subclass ? entryKey(level.subclass) : UNCHOSEN}
              onChange={(value) => {
                const each = target.subclasses.find(
                  (option) => entryKey(subclassRef(option)) === value,
                );
                plan.setSubclass(each && subclassRef(each));
              }}
            />
          )}
        </FormField>
      )}
      {grant && candidate && (
        <section aria-labelledby={improvementId} className="flex flex-col gap-1.5">
          <h3 id={improvementId} className="font-semibold text-label text-muted uppercase">
            {grantTitle(grant, names)}
          </h3>
          <ImprovementField
            name={`Level ${grant.level}`}
            improvement={plan.improvement}
            feats={plan.featRows}
            candidate={candidate}
            onChange={plan.setImprovement}
          />
        </section>
      )}
      {plan.offerings.map((offering) => (
        <FeatureOfferingField
          key={featureKey(offering.feature)}
          offering={offering}
          taken={plan.chosen(offering)}
          onChoose={(option) => plan.choose(offering, option)}
        />
      ))}
      {plan.pickings.map((picking) => (
        <FeaturePicksField
          key={featureKey(picking.feature)}
          characterId={characterId}
          edition={edition}
          picking={picking}
          choices={plan.featureChoices}
          proficiencies={plan.proficiencies}
          onChange={plan.pick}
        />
      ))}
      <LevelUpOptions plan={plan} />
      <LevelUpSpells
        key={`spells:${entryKey(level.class)}`}
        edition={edition}
        className={target.name}
        picks={plan.spellPicks}
      />
    </>
  );
}
