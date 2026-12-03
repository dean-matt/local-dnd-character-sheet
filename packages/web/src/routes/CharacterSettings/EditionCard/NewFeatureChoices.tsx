import { type CharacterDefinition, type FeatureKey, featureKey } from "@dnd/character";
import { FeatureOfferingField } from "../../../components/FeatureOfferingField.tsx";
import { FeaturePicksField } from "../../../components/FeaturePicksField.tsx";
import { takenOption, withFeatureChoice, withFeaturePicks } from "../../../lib/featureChoices.ts";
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
  return (
    <>
      {asks.offerings.map((offering) => (
        <FeatureOfferingField
          key={featureKey(offering.feature)}
          offering={offering}
          taken={takenOption(choices, offering.feature, offering.options)}
          onChoose={(option) =>
            onChange(offering.feature, (held) =>
              withFeatureChoice(held, offering.feature, [option]),
            )
          }
        />
      ))}
      {asks.pickings.map((picking) => (
        <FeaturePicksField
          key={featureKey(picking.feature)}
          characterId={characterId}
          edition={edition}
          picking={picking}
          choices={choices}
          proficiencies={proficiencies}
          onChange={({ feature }, change) =>
            onChange(feature, (held) => withFeaturePicks(held, feature, change))
          }
        />
      ))}
    </>
  );
}
