import { type CharacterDefinition, featureKey } from "@dnd/character";
import { useCharacterDerived } from "../hooks/useCharacterDerived.ts";
import type { FeaturePicks } from "../lib/featureChoices.ts";
import type { FeaturePicking } from "../lib/featureOfferings.ts";
import { OfferFields } from "./OfferFields.tsx";

/**
 * The picks one feature asks for, held in a draft's `featureChoices` until it is saved. A
 * skill pick of expertise is offered from `proficiencies`, those the draft holds.
 */
export function FeaturePicksField({
  characterId,
  edition,
  picking,
  choices,
  proficiencies,
  onChange,
}: {
  characterId: string;
  edition: CharacterDefinition["edition"];
  picking: FeaturePicking;
  choices: CharacterDefinition["featureChoices"];
  proficiencies: CharacterDefinition["proficiencies"];
  onChange: (picking: FeaturePicking, change: (picks: FeaturePicks) => FeaturePicks) => void;
}) {
  const derived = useCharacterDerived(characterId).data;
  const key = featureKey(picking.feature);
  const stored = choices.find((choice) => featureKey(choice.feature) === key);
  return (
    <div className="flex flex-col gap-1.5">
      <h3 className="font-semibold text-label text-muted uppercase">{picking.feature.name}</h3>
      <div className="flex flex-wrap items-end gap-2">
        <OfferFields
          name={picking.feature.name}
          edition={edition}
          proficiencies={proficiencies}
          derived={derived}
          offers={picking.offers}
          picks={stored?.picks}
          onChange={(_, change) => onChange(picking, change)}
        />
      </div>
    </div>
  );
}
