import { type CharacterDerived, type CharacterRecord, featureKey } from "@dnd/character";
import { useId } from "react";
import { EmptyState } from "../../../EmptyState.tsx";
import { BeastCompanionCard } from "./BeastCompanionCard.tsx";
import { CompanionCard } from "./CompanionCard.tsx";
import { GROUP_HEADING } from "./groupHeading.ts";
import { Summons } from "./Summons/Summons.tsx";

/**
 * The creature each held feature grants, such as the Steel Defender, its stat block scaled to the
 * character: the proficiency bonus, the class's spell attack bonus and the hit points the derived
 * block computes. Where a feature offers several, as Primal Companion offers three beasts, the
 * player picks one, saved with the feature's choices. Where a feature offers any beast within
 * limits, as Ranger's Companion does, the player picks one from the catalog. Then the creatures
 * the player has summoned, by a spell or from the catalog.
 */
export function CompanionsSection({
  character,
  derived,
}: {
  character: CharacterRecord | undefined;
  derived: CharacterDerived | undefined;
}) {
  const heading = useId();
  if (!character || !derived) return <EmptyState>Companions isn't available yet.</EmptyState>;
  const granted = derived.companions.length + derived.beastCompanions.length > 0;
  return (
    <div className="flex flex-col gap-3">
      {granted && (
        <section aria-labelledby={heading} className="flex flex-col gap-3">
          <h2 id={heading} className={GROUP_HEADING}>
            Feature Companions
          </h2>
          {derived.companions.map((companion) => (
            <CompanionCard
              key={featureKey(companion.feature)}
              character={character}
              derived={derived}
              companion={companion}
            />
          ))}
          {derived.beastCompanions.map((companion) => (
            <BeastCompanionCard
              key={featureKey(companion.feature)}
              character={character}
              derived={derived}
              companion={companion}
            />
          ))}
        </section>
      )}
      <Summons character={character} derived={derived} />
    </div>
  );
}
