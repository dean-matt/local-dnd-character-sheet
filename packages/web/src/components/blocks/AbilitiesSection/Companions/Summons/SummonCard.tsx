import { monsterEntries, spellSummonEntries } from "@dnd/catalog";
import {
  type CharacterDerived,
  type CharacterRecord,
  type Summon,
  summonName,
  withSummonHitPoints,
} from "@dnd/character";
import { useCharacterSpells } from "../../../../../hooks/useCharacterSpells.ts";
import { useMonsterRow } from "../../../../../hooks/useMonsterRow.ts";
import { Card } from "../../../../Card.tsx";
import { MonsterRow } from "../../../../MonsterRow.tsx";
import { RulesEntries } from "../../../../RulesEntries/RulesEntries.tsx";
import { RollingCreature } from "../../../../rollerContext.ts";
import { CompanionHitPoints } from "../CompanionHitPoints.tsx";
import { summonAttackBonus } from "./summonAttackBonus.ts";

const ACTION =
  "font-semibold text-label hover:underline aria-disabled:cursor-not-allowed aria-disabled:opacity-50";

/**
 * One summoned creature: its hit points with Damage and Heal, and its stat block at the level
 * cast, or as printed where no spell summoned it.
 */
export function SummonCard({
  character,
  derived,
  summon,
  busy,
  onDismiss,
}: {
  character: CharacterRecord;
  derived: CharacterDerived;
  summon: Summon;
  busy: boolean;
  onDismiss: () => void;
}) {
  const monster = useMonsterRow(summon.creature);
  const spells = useCharacterSpells(character.id).data?.spells;
  const name = summonName(summon);
  const { spell } = summon;
  const origin = spells?.find(
    (each) => spell && each.name === spell.ref.name && each.source === spell.ref.source,
  )?.origin?.name;
  return (
    <Card
      title={name}
      aside={summon.name && <span className="text-muted">{summon.creature.name}</span>}
      action={
        <button
          type="button"
          aria-label={`Dismiss ${name}`}
          aria-disabled={busy}
          onClick={() => !busy && onDismiss()}
          className={ACTION}
        >
          Dismiss
        </button>
      }
    >
      {spell && (
        <p className="mb-1.5 text-muted text-row">
          {spell.ref.name}, level {spell.level}
        </p>
      )}
      <MonsterRow
        name={summon.creature.name}
        monster={monster}
        body={(row) => (
          <>
            <CompanionHitPoints
              characterId={character.id}
              name={name}
              maximum={summon.hitPoints.maximum}
              read={(state) =>
                state.summons.find((each) => each.id === summon.id)?.hitPoints.current ?? 0
              }
              write={(state, next) => withSummonHitPoints(state, summon.id, next)}
            />
            <RollingCreature value={name}>
              <RulesEntries
                entries={
                  spell
                    ? spellSummonEntries(row.json, {
                        level: spell.level,
                        attackBonus: summonAttackBonus(derived, origin),
                        hitPoints: summon.hitPoints.maximum,
                      })
                    : monsterEntries(row.json, row.edition)
                }
              />
            </RollingCreature>
          </>
        )}
      />
    </Card>
  );
}
