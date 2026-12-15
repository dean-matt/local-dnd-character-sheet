/**
 * The Attacks & Spellcasting card: a row per equipped weapon, the off-hand attack of a
 * second light weapon, an unarmed strike for every character, then a row per casting class's spell attack for a spell the list below does not cover. Every number comes off the derived
 * block; a weapon's name comes off `/characters/{id}/inventory`, since the derived block keys a weapon by its entry.
 * Where an item deals extra damage by a target's alignment, the damage cell asks for the target's alignment, since an attack carries no target.
 * Damage a feature offers is taken in the row's Roll options popover, and its slot or once-a-turn use is spent before the damage roll.
 * After them, every spell the character has ready, grouped by level, each with its attack or save, its damage and a Cast control.
 * While Polymorphed, the form's attacks stand in for every row, spell attacks included, since a form that casts carries its spellcasting in its stat block.
 * A weapon with Cleave adds a row for its second attack, and Nick moves the off-hand attack into the Attack action; each is spent once a turn as it is rolled.
 */
import {
  type CharacterDerived,
  type CharacterRecord,
  derivedValue,
  displayName,
  entryKey,
  formAttacks,
  houseRule,
  overrideKey,
} from "@dnd/character";
import { beastSpellsCovers, formLimits } from "../../../../lib/formLimits.ts";
import { rollTerms } from "../../../../lib/rollTerms.ts";
import { readySpells, spellCaster } from "../../../../lib/spellCaster.ts";
import { Announcer } from "../../../Announcer.tsx";
import { Card } from "../../../Card.tsx";
import { SplitRoll } from "../../../SplitRoll.tsx";
import { AbsentValue } from "../../AbsentValue.tsx";
import { AttackRoll } from "../../AttackRoll.tsx";
import { CastingBlockedNote } from "../../CastingBlockedNote.tsx";
import { OverrideMarks } from "../../OverrideMarks.tsx";
import { RollBreakdown } from "../../RollBreakdown.tsx";
import { signed } from "../../signed.ts";
import { leftIn, meleeFlanking, useStrikes, weaponNotes } from "../../useStrikes.tsx";
import { AttackRow } from "./AttackRow.tsx";
import { FormAttacks } from "./FormAttacks.tsx";
import { ReadySpellRows } from "./ReadySpellRows.tsx";
import { StrikeRow } from "./StrikeRow.tsx";
import { UnavailableAttacks } from "./UnavailableAttacks.tsx";
import { WeaponMastery } from "./WeaponMastery.tsx";
import { WeaponMasteryChoice } from "./WeaponMasteryChoice.tsx";

export function Attacks({
  character,
  derived,
}: {
  character: CharacterRecord;
  derived: CharacterDerived;
}) {
  const {
    names,
    open,
    rolling,
    spells,
    definition,
    replace,
    crit,
    setCritical,
    used,
    vexOf,
    vexBox,
    markVex,
    heldEffects,
    held,
    attackEffects,
    unarmed,
    offHand,
    weapons,
    nameOf,
    picked,
    setPicked,
    refused,
    spend,
    spendOnce,
    recoverer,
    strike,
  } = useStrikes(character, derived);
  const strikeRow = (params: Parameters<typeof strike>[0]) => (
    <StrikeRow key={params.key} outlined={rolling} parts={strike(params)} />
  );

  const limits = held && formLimits(held.kind, held.form.name, character.name, derived.beastSpells);
  // A Wild Shape with Beast Spells keeps the spell attacks of each class the feature reaches.
  const castsInForm = (caster: CharacterDerived["spellcasting"][number]) =>
    held?.kind === "wildShape" && beastSpellsCovers(derived.beastSpells, caster.class);
  const nickNow = offHand?.nick === true && !used("Nick");
  const strikes = [
    ...weapons.flatMap((attack) => {
      const name = nameOf(attack.entry);
      const rowKey = overrideKey("attacks", attack, definition);
      const row = strikeRow({
        key: attack.entry,
        name,
        rowKey,
        overrideKey: rowKey,
        ability: attack.ability,
        attack,
        flanking: meleeFlanking(attack, definition),
        beforeRoll: attack.ammunition ? () => spend(attack, name) : undefined,
        notes: (
          <>
            <WeaponMastery name={name} attack={attack} used={used} markVex={markVex} />
            {weaponNotes(
              attack,
              {
                name: nameOf,
                picked: picked[attack.entry],
                pick: (entry) => setPicked((now) => ({ ...now, [attack.entry]: entry })),
                recover: recoverer(attack),
              },
              refused[attack.entry]?.left === leftIn(attack)
                ? refused[attack.entry]?.message
                : undefined,
            )}
          </>
        ),
      });
      const { cleaveModifier, damage } = attack;
      if (!open || !cleaveModifier || !damage) return [row];
      return [
        row,
        strikeRow({
          key: `${attack.entry}-cleave`,
          name: `${name} (Cleave)`,
          rowKey: `${rowKey}.cleave`,
          overrideKey: undefined,
          ability: attack.ability,
          attack: { ...attack, damage: { ...damage, modifier: cleaveModifier } },
          flanking: meleeFlanking(attack, definition),
          beforeRoll: () => spendOnce("Cleave"),
          notes: (
            <p className="font-semibold text-label">
              {used("Cleave")
                ? "Used this turn"
                : "A second creature within 5 feet of the first, once a turn"}
            </p>
          ),
        }),
      ];
    }),
    offHand &&
      strikeRow({
        key: "off-hand",
        name: `${nameOf(offHand.entry)} (off-hand)`,
        rowKey: "offHandAttack",
        overrideKey: "offHandAttack",
        ability: offHand.ability,
        attack: offHand,
        flanking: meleeFlanking(offHand, definition),
        beforeRoll: nickNow ? () => spendOnce("Nick") : undefined,
        notes: (
          <p className="font-semibold text-label">
            {nickNow ? "Part of the Attack action with Nick, once a turn" : "Bonus action"}
          </p>
        ),
      }),
    strikeRow({
      key: "unarmed",
      name: "Unarmed Strike",
      rowKey: "unarmedStrike",
      overrideKey: "unarmedStrike",
      ability: "str",
      attack: unarmed,
      flanking: houseRule(definition, "flanking"),
    }),
  ];
  const spellAttacks = derived.spellcasting.map((caster) => {
    const origin = displayName(caster.class, names);
    const name = `${origin} spell attack`;
    const spellKey = `spell:${entryKey(caster.class)}`;
    return (
      <AttackRow
        key={entryKey(caster.class)}
        name={name}
        options={rolling}
        rollDamage={<AbsentValue />}
        afterDamage={
          <OverrideMarks fields={[{ what: "bonus", value: caster.attackBonus, format: signed }]} />
        }
        attackOptions={vexBox(spellKey)}
        rollAttack={
          <SplitRoll
            outlined={rolling}
            name={name}
            wide
            info={
              <RollBreakdown
                columns={[
                  {
                    title: "Attack bonus",
                    name: `${name} bonus`,
                    value: caster.attackBonus,
                    format: signed,
                    overrideKey: `${overrideKey("spellcasting", caster, definition)}.attackBonus`,
                  },
                ]}
                effects={attackEffects(caster.ability)}
              />
            }
          >
            <AttackRoll
              label={name}
              type="spell-attack"
              origin={origin}
              bonus={derivedValue(caster.attackBonus)}
              terms={rollTerms(caster.attackBonus)}
              effects={attackEffects(caster.ability)}
              critAt={20}
              vex={vexOf(spellKey)}
              onRolled={(hit) => setCritical(spellKey, hit)}
            />
          </SplitRoll>
        }
        notes={
          <>
            {crit[spellKey] && <p className="font-semibold text-label">Critical hit</p>}
            <CastingBlockedNote armor={derived.castingBlockedBy} />
          </>
        }
      />
    );
  });
  const keptInForm = derived.spellcasting.map(castsInForm);
  const formSpellAttacks = spellAttacks.filter((_, i) => keptInForm[i]);
  const own = [...strikes, ...spellAttacks.filter((_, i) => !keptInForm[i])].filter(Boolean);
  const ready = readySpells(spells.data?.spells ?? [], derived.spellcasting);
  const spellKeptInForm = (spell: (typeof ready)[number]) => {
    const caster = spellCaster(spell, derived.spellcasting);
    return caster !== undefined && castsInForm(caster);
  };
  const spellRows = (kept: boolean) => (
    <ReadySpellRows
      spells={ready.filter((spell) => spellKeptInForm(spell) === kept)}
      characterId={character.id}
      derived={derived}
      characterLevel={definition.levels.length}
      waiveComponents={houseRule(definition, "waiveMaterialComponents")}
      effects={attackEffects}
    />
  );

  return (
    <Card title="Attacks & Spellcasting">
      <table className="w-full table-fixed text-body">
        <colgroup>
          <col />
          <col className="w-32" />
          <col />
          <col className="w-10" />
        </colgroup>
        <thead className="font-semibold text-[10px] text-muted uppercase tracking-[0.06em]">
          <tr>
            <th scope="col" className="px-0.5 pb-0.5 text-left">
              Name
            </th>
            <th scope="col" className="px-0.5 pb-0.5 text-left">
              To hit
            </th>
            <th scope="col" className="px-0.5 pb-0.5 text-left">
              Damage
            </th>
            <th scope="col" className="px-0 pb-0.5">
              <span className="sr-only">Roll options</span>
            </th>
          </tr>
        </thead>
        {held ? (
          <>
            <FormAttacks
              form={held.form.name}
              attacks={formAttacks(held.form, held.state, definition)}
              effects={heldEffects}
            />
            {formSpellAttacks}
            {spellRows(true)}
          </>
        ) : (
          <>
            {own}
            {spellRows(false)}
          </>
        )}
        {limits && (
          <UnavailableAttacks
            label={`${character.name}'s attacks, ${limits.unavailable}`}
            why={limits.attacks}
            count={own.length + ready.filter((spell) => !spellKeptInForm(spell)).length}
          >
            {own}
            {spellRows(false)}
          </UnavailableAttacks>
        )}
      </table>
      {!held && <WeaponMasteryChoice character={character} derived={derived} />}
      <Announcer announced={replace.announced} />
    </Card>
  );
}
