import { summonEntries } from "@dnd/catalog";
import { type CharacterDerived, type CharacterRecord, derivedValue, refKey } from "@dnd/character";
import { useMonsterRow } from "../../../hooks/useMonsterRow.ts";
import { takenOption } from "../../../lib/featureChoices.ts";
import { Card } from "../../Card.tsx";
import { FeatureChoiceField } from "../../FeatureChoiceField.tsx";
import { MonsterRow } from "../../MonsterRow.tsx";
import { RulesEntries } from "../../RulesEntries/RulesEntries.tsx";
import { RollingCreature } from "../../rollerContext.ts";
import { CompanionHitPoints } from "./CompanionHitPoints.tsx";
import { featureHitPoints } from "./featureHitPoints.ts";

/**
 * One feature's creature: the picker where it offers several, then the hit points and stat block
 * of the one taken, scaled by the character's modifiers, whose rolls are logged under its name.
 */
export function CompanionCard({
  character,
  derived,
  companion,
}: {
  character: CharacterRecord;
  derived: CharacterDerived;
  companion: CharacterDerived["companions"][number];
}) {
  const options = companion.creatures.map(({ ref }) => ref);
  const picked =
    options.length === 1
      ? options[0]
      : takenOption(character.definition.featureChoices, companion.feature, options);
  const creature = companion.creatures.find(({ ref }) => picked && refKey(ref) === refKey(picked));
  const monster = useMonsterRow(creature?.ref ?? null);
  return (
    <Card title={creature?.ref.name ?? companion.feature.name}>
      {options.length > 1 && (
        <div className="mb-1.5 max-w-xs">
          <FeatureChoiceField
            character={character}
            choice={{ feature: companion.feature, count: 1, options }}
          />
        </div>
      )}
      {creature ? (
        <MonsterRow
          name={creature.ref.name}
          monster={monster}
          body={(row) => (
            <>
              <CompanionHitPoints
                characterId={character.id}
                {...featureHitPoints(
                  derived,
                  companion.feature,
                  creature.ref,
                  derivedValue(creature.hitPoints),
                )}
              />
              <RollingCreature value={creature.ref.name}>
                <RulesEntries
                  entries={summonEntries(row.json, {
                    proficiencyBonus: derivedValue(derived.proficiencyBonus),
                    attackBonus: companion.attackBonus && derivedValue(companion.attackBonus),
                    hitPoints: derivedValue(creature.hitPoints),
                    hitDice: creature.hitDice,
                    armorClassBonus: creature.armorClassBonus,
                    abilityModifier: (ability) => derivedValue(derived.abilityModifiers[ability]),
                  })}
                />
              </RollingCreature>
            </>
          )}
        />
      ) : (
        <p className="text-muted">Choose which creature {companion.feature.name} grants.</p>
      )}
    </Card>
  );
}
