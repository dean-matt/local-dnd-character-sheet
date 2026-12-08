import type { SheetSpell } from "@dnd/catalog";
import {
  type Ability,
  type CharacterDerived,
  derivedValue,
  type RollEffectEntry,
  spellBonuses,
  spellDamageDice,
} from "@dnd/character";
import { useState } from "react";
import { rollTerms } from "../../../../lib/rollTerms.ts";
import { castingClass, spellCaster, withCastingOrigin } from "../../../../lib/spellCaster.ts";
import { DetailTrigger } from "../../../DetailTrigger.tsx";
import { RollBonusButton } from "../../../RollBonusButton.tsx";
import { RulesEntries } from "../../../RulesEntries/RulesEntries.tsx";
import { RollingSpell } from "../../../rollerContext.ts";
import { AbsentValue } from "../../AbsentValue.tsx";
import { CastSpell } from "../../CastSpell/CastSpell.tsx";
import { LockedCast } from "../../LockedCast.tsx";
import { signed } from "../../signed.ts";
import { AttackRoll } from "./AttackRoll.tsx";
import { AttackRow } from "./AttackRow.tsx";

type Spell = Extract<SheetSpell, { resolved: true }>;

/** The damage roll at the spell's own level, or a cantrip's at `characterLevel`, with the bonuses that always apply. */
function damageRoll(derived: CharacterDerived, spell: Spell, characterLevel: number) {
  const base = spellDamageDice(spell, spell.level, characterLevel);
  if (!base) return undefined;
  const always = spellBonuses(
    derived.spellModifiers,
    withCastingOrigin(derived, spell),
    "damage",
    spell.level,
  ).filter(({ offer }) => offer === null);
  return {
    dice: [base, ...always.flatMap(({ dice }) => (dice ? [dice] : []))].join("+"),
    bonus: always.reduce((sum, { bonus }) => sum + bonus, 0),
    terms: always.flatMap(({ source, bonus }) => (bonus === 0 ? [] : [{ source, value: bonus }])),
    sources: always.map(({ source }) => ` with ${source}`).join(""),
  };
}

/**
 * One spell the character has ready, on the Attacks & Spellcasting card: its attack bonus or its
 * save DC and ability, its damage with roll buttons, and the Cast control the Spells page offers.
 * The name opens the rules text. A natural 20 on the attack doubles the damage dice.
 */
export function SpellAttackRow({
  spell,
  characterId,
  derived,
  characterLevel,
  waiveComponents,
  effects,
}: {
  spell: Spell;
  characterId: string;
  derived: CharacterDerived;
  characterLevel: number;
  waiveComponents: boolean;
  /** The roll effects on an attack made with `ability`. */
  effects: (ability: Ability) => readonly RollEffectEntry[];
}) {
  const [critical, setCritical] = useState(false);
  const caster = castingClass(derived, spell);
  const attack = spell.attack && caster;
  const save = spell.saves && caster;
  const damage = damageRoll(derived, spell, characterLevel);
  const types = (spell.damageTypes ?? []).join(", ");
  const numbers = [
    attack && signed(derivedValue(attack.attackBonus)),
    save &&
      `DC ${derivedValue(save.saveDc)} ${spell.saves?.map((ability) => ability.toUpperCase()).join("/")}`,
  ].filter(Boolean);
  const attackEffects = attack ? effects(attack.ability) : [];
  return (
    <AttackRow
      name={spell.name}
      heading={
        <DetailTrigger
          title={spell.name}
          detail={
            <RollingSpell value={spell.name}>
              <RulesEntries entries={spell.entries} />
            </RollingSpell>
          }
          className="block max-w-full truncate underline decoration-dotted"
        >
          {spell.name}
        </DetailTrigger>
      }
      effects={attackEffects}
      bonus={numbers.length > 0 ? numbers.join(", ") : <AbsentValue />}
      damage={
        damage ? (
          `${damage.dice}${damage.bonus ? signed(damage.bonus) : ""} ${types}`.trim()
        ) : (
          <AbsentValue />
        )
      }
      rollAttack={
        attack && (
          <AttackRoll
            label={`${spell.name} attack`}
            type="spell-attack"
            origin={spell.name}
            bonus={derivedValue(attack.attackBonus)}
            terms={rollTerms(attack.attackBonus)}
            effects={attackEffects}
            critAt={20}
            onRolled={(hit) => setCritical(hit)}
          />
        )
      }
      rollDamage={
        damage && (
          <RollBonusButton
            label={`${spell.name} damage${damage.sources}`}
            type="spell-damage"
            origin={spell.name}
            dice={damage.dice}
            bonus={damage.bonus}
            terms={damage.terms.length > 0 ? damage.terms : undefined}
            critical={critical}
            onRolled={() => setCritical(false)}
          />
        )
      }
      notes={
        <>
          {critical && <p className="font-semibold text-label">Critical hit</p>}
          <LockedCast
            characterId={characterId}
            name={spell.name}
            spell={{
              caster: spellCaster(spell, derived.spellcasting)?.class,
              components: spell.components,
              waiveMaterials: waiveComponents,
            }}
            beastSpells={derived.beastSpells}
          >
            <CastSpell
              characterId={characterId}
              derived={derived}
              characterLevel={characterLevel}
              waiveComponents={waiveComponents}
              spell={spell}
            />
          </LockedCast>
        </>
      }
    />
  );
}
