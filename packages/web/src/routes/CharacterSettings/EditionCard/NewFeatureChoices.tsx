import { type CharacterDefinition, type FeatureKey, featureKey, refKey } from "@dnd/character";
import { FormField } from "../../../components/FormField.tsx";
import { OfferFields } from "../../../components/OfferFields.tsx";
import { Select } from "../../../components/Select.tsx";
import { useCharacterDerived } from "../../../hooks/useCharacterDerived.ts";
import { useDisabledSources } from "../../../hooks/useDisabledSources.ts";
import {
  shownOptions,
  takenOption,
  withFeatureChoice,
  withFeaturePicks,
} from "../../../lib/featureChoices.ts";
import type { FeatureAsks } from "./featureAsks.ts";

type Choices = CharacterDefinition["featureChoices"];

export interface NewFeatureChoicesProps {
  characterId: string;
  edition: CharacterDefinition["edition"];
  /** The choices the new class and subclass features ask for that this list shows. */
  asks: FeatureAsks;
  choices: Choices;
  /** The proficiencies the character holds once changed, which an expertise pick is offered from. */
  proficiencies: CharacterDefinition["proficiencies"];
  onChange: (feature: FeatureKey, change: (choices: Choices) => Choices) => void;
}

/**
 * A control for each choice a new class or subclass feature asks for: the option a feature
 * offers a choice of, and each proficiency, language or tool a feature lets the player pick.
 */
export function NewFeatureChoices({
  characterId,
  edition,
  asks,
  choices,
  proficiencies,
  onChange,
}: NewFeatureChoicesProps) {
  const derived = useCharacterDerived(characterId).data;
  const disabled = useDisabledSources();
  return (
    <>
      {asks.offerings.map(({ feature, options }) => {
        const taken = takenOption(choices, feature, options);
        return (
          <FormField key={featureKey(feature)} label={feature.name}>
            {(control) => (
              <Select
                {...control}
                options={shownOptions(options, taken, disabled).map((each) => ({
                  value: refKey(each),
                  label: each.name,
                }))}
                value={taken ? refKey(taken) : "Choose one"}
                onChange={(value) => {
                  const option = options.find((each) => refKey(each) === value);
                  if (option)
                    onChange(feature, (held) => withFeatureChoice(held, feature, [option]));
                }}
              />
            )}
          </FormField>
        );
      })}
      {asks.pickings.map(({ feature, offers }) => {
        const key = featureKey(feature);
        return (
          <div key={key} className="flex flex-col gap-1.5">
            <h4 className="font-semibold text-label text-muted uppercase">{feature.name}</h4>
            <div className="flex flex-wrap items-end gap-2">
              <OfferFields
                name={feature.name}
                edition={edition}
                proficiencies={proficiencies}
                derived={derived}
                offers={offers}
                picks={choices.find((choice) => featureKey(choice.feature) === key)?.picks}
                onChange={(_, change) =>
                  onChange(feature, (held) => withFeaturePicks(held, feature, change))
                }
              />
            </div>
          </div>
        );
      })}
    </>
  );
}
