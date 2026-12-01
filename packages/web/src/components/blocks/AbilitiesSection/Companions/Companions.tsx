import { type CharacterDerived, type CharacterRecord, featureKey } from "@dnd/character";
import { CompanionCard } from "./CompanionCard.tsx";

/**
 * The creature each held feature grants, such as the Steel Defender, its stat block scaled to the
 * character: the proficiency bonus, the class's spell attack bonus and the hit points the derived
 * block computes. Where a feature offers several, as Primal Companion offers three beasts, the
 * player picks one, saved with the feature's choices.
 */
export function Companions({
  character,
  derived,
}: {
  character: CharacterRecord;
  derived: CharacterDerived;
}) {
  return derived.companions.map((companion) => (
    <CompanionCard
      key={featureKey(companion.feature)}
      character={character}
      derived={derived}
      companion={companion}
    />
  ));
}
