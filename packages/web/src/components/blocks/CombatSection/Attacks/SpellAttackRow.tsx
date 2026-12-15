import type { SheetSpell } from "@dnd/catalog";
import {
  type Ability,
  type CharacterDerived,
  derivedValue,
  type RollEffectEntry,
  spellBonuses,
  spellDamageDice,
  spellDamageRolls,
  spellRoll,
} from "@dnd/character";
import { useState } from "react";
import { useRollingFor } from "../../../../hooks/useRollingFor.ts";
import { spellDamageLabel, spellRollLabel } from "../../../../lib/castRolls.ts";
import { rollTerms } from "../../../../lib/rollTerms.ts";
import { castingClass, spellCaster, withCastingOrigin } from "../../../../lib/spellCaster.ts";
import { spellDamageParts } from "../../../../lib/spellDamageParts.ts";
import { DetailTrigger } from "../../../DetailTrigger.tsx";
import { RulesEntries } from "../../../RulesEntries/RulesEntries.tsx";
import { RollingSpell } from "../../../rollerContext.ts";
import { SplitRoll } from "../../../SplitRoll.tsx";
import { AbsentValue } from "../../AbsentValue.tsx";
import { AttackRoll } from "../../AttackRoll.tsx";
import { CastSpell } from "../../CastSpell/CastSpell.tsx";
import { DamageBreakdown } from "../../DamageBreakdown.tsx";
import { DamageFace } from "../../DamageFace.tsx";
import { LockedCast } from "../../LockedCast.tsx";
import { RollBreakdown } from "../../RollBreakdown.tsx";
import { signed } from "../../signed.ts";
import { AttackRow } from "./AttackRow.tsx";
import { SpellDamageRoll } from "./SpellDamageRoll.tsx";

type Spell = Extract<SheetSpell, { resolved: true }>;

/** The damage rolls at the spell's own level, or a cantrip's at `characterLevel` with one for each beam, with the bonuses that always apply. */
function damageRoll(derived: CharacterDerived, spell: Spell, characterLevel: number) {
  const base = spellDamageDice(spell, spell.level, characterLevel);
  if (!base) return undefined;
  const always = spellBonuses(
    derived.spellModifiers,
    withCastingOrigin(derived, spell),
    "damage",
    spell.level,
  ).filter(({ offer }) => offer === null);
  const rolls = spellDamageRolls(spell, base, always, characterLevel).map((each) => ({
    ...each,
    label: spellDamageLabel(spell.name, each),
  }));
  const beams = rolls.length > 1 ? `, ${rolls.length} beams` : "";
  return { base, always, rolls, label: spellRollLabel(`${spell.name} damage${beams}`, always) };
}

/**
 * A spell's damage as `DamageBreakdown` takes it: the spell's dice and any a bonus adds, each with
 * its source, and the flat bonuses of one roll as the modifier, absent where there are none.
 */
function damageBreakdown(
  spell: Spell,
  damage: NonNullable<ReturnType<typeof damageRoll>>,
  characterLevel: number,
) {
  const terms = damage.rolls[0]?.terms ?? [];
  return {
    dice: {
      // The bonuses' flat amounts zeroed, the notation holds the dice alone, in the roll's order.
      total: spellRoll(
        damage.base,
        damage.always.map((bonus) => ({ ...bonus, bonus: 0 })),
      ).notation,
      parts: [
        {
          label: spell.name,
          value: spellDamageParts(spell, damage.base, characterLevel).join(" · "),
        },
        ...damage.always.flatMap(({ source, dice }) =>
          dice ? [{ label: source, value: dice }] : [],
        ),
      ],
    },
    modifier:
      terms.length > 0
        ? {
            computed: terms.reduce((sum, { value }) => sum + value, 0),
            manual: null,
            terms: terms.map(({ source, value }) => ({ label: source, value })),
          }
        : undefined,
  };
}

/**
 * One spell the character has ready, on the Attacks & Spellcasting card: its attack bonus or its
 * save DC and ability, its damage with roll buttons, and the Cast control the Spells page offers.
 * The name opens the rules text. A natural 20 on the attack doubles the damage dice of every beam.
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
  const rolling = useRollingFor() !== null;
  const caster = castingClass(derived, spell);
  const attack = spell.attack && caster;
  const save = spell.saves && caster;
  const damage = damageRoll(derived, spell, characterLevel);
  const saveText =
    save &&
    `DC ${derivedValue(save.saveDc)} ${spell.saves?.map((ability) => ability.toUpperCase()).join("/")}`;
  const attackEffects = attack ? effects(attack.ability) : [];
  // Without the dice, the parts are the types and the beams the face prints beside them.
  const parts = spellDamageParts(spell, undefined, characterLevel);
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
      options={rolling && attack !== undefined && attack !== null}
      rollAttack={
        <span className="flex flex-col items-start gap-1">
          {attack && (
            <SplitRoll
              outlined={rolling}
              name={`${spell.name} attack`}
              wide
              info={
                (attackEffects.length > 0 || (attack.attackBonus.terms ?? []).length > 0) && (
                  <RollBreakdown
                    columns={[
                      {
                        title: "Attack bonus",
                        name: `${spell.name} attack bonus`,
                        value: attack.attackBonus,
                        format: signed,
                      },
                    ]}
                    effects={attackEffects}
                  />
                )
              }
            >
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
            </SplitRoll>
          )}
          {saveText && <span className="font-semibold">{saveText}</span>}
          {!attack && !save && <AbsentValue />}
        </span>
      }
      rollDamage={
        damage ? (
          <SplitRoll
            outlined={rolling}
            name={`${spell.name} damage`}
            wide
            info={
              <DamageBreakdown
                name={spell.name}
                {...damageBreakdown(spell, damage, characterLevel)}
              />
            }
          >
            <SpellDamageRoll
              label={damage.label}
              origin={spell.name}
              rolls={damage.rolls}
              critical={critical}
              onRolled={() => setCritical(false)}
              face={
                <DamageFace
                  dice={damage.rolls[0]?.notation ?? ""}
                  deals={parts.join(" · ")}
                  critical={critical}
                />
              }
            />
          </SplitRoll>
        ) : (
          <AbsentValue />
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
