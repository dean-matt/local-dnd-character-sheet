import type { SheetSpell } from "@dnd/catalog";
import type { CharacterDerived, EntryRef } from "@dnd/character";
import type { ReactNode } from "react";
import { renamedAt } from "../../../../../lib/renamed.ts";
import { firstLine } from "../../../../../lib/rulesProse.ts";
import {
  castingTime,
  spellComponents,
  spellDuration,
  spellRange,
} from "../../../../../lib/spellFacts.ts";
import { rowPickedFor } from "../../../../../lib/spellGrantors.ts";
import { schoolName } from "../../../../../lib/spellSchool.ts";
import { EditHomebrewButton } from "../../../../EditHomebrewButton.tsx";
import { ListRow } from "../../../../ListRow/ListRow.tsx";
import { NotFoundTag } from "../../../../NotFoundTag.tsx";
import { RemoveButton } from "../../../../RemoveButton.tsx";
import { RulesEntries } from "../../../../RulesEntries/RulesEntries.tsx";
import { RollingSpell } from "../../../../rollerContext.ts";
import { Tag } from "../../../../Tag.tsx";
import { AlwaysPrepared } from "./AlwaysPrepared.tsx";
import { CastSpell } from "./CastSpell.tsx";
import { LockedCast } from "./LockedCast.tsx";
import { PreparedToggle } from "./PreparedToggle.tsx";
import { SpellDamageChips } from "./SpellDamageChips.tsx";
import { SpellFact } from "./SpellFact.tsx";

/** The row or class feature a spell is always prepared for, if it is picked for one. */
const preparedFor = (spell: SheetSpell, featureGranted: boolean) =>
  rowPickedFor(spell) ?? (featureGranted ? spell.pickedFor : undefined);

/**
 * `index` is the spell's place in the definition, which names its field in the report.
 * `className` names the class the spell belongs to, where more than one casts, and `caster` is
 * that class whether or not more than one does. A spell
 * `preparable` prepares through its toggle; one a class feature grants (`featureGranted`) is
 * always prepared; any other carries a Prepared or Known mark. A
 * spell that resolved can be cast from the row, unless a form rules it out. `summon` sits beside
 * Cast, on a spell that summons a creature.
 */
export function SpellRow({
  spell,
  index,
  characterId,
  derived,
  characterLevel,
  waiveComponents,
  className,
  caster,
  preparable,
  featureGranted,
  busy,
  onPrepare,
  onRemove,
  summon,
}: {
  spell: SheetSpell;
  index: number;
  characterId: string;
  derived: CharacterDerived;
  characterLevel: number;
  waiveComponents: boolean;
  className: string | undefined;
  caster: EntryRef | undefined;
  preparable: boolean;
  featureGranted: boolean;
  busy: boolean;
  onPrepare: (prepared: boolean) => void;
  onRemove: () => void;
  summon?: ReactNode;
}) {
  const classTag = className && <Tag>{className}</Tag>;
  // A spell an item or another row grants is no definition entry, so it has nothing to remove.
  const grantor = spell.fromItem ?? spell.fromGrantor;
  const remove = grantor ? undefined : (
    <RemoveButton name={spell.name} onRemove={onRemove} busy={busy} />
  );
  const alwaysPrepared =
    spell.resolved &&
    spell.level > 0 &&
    !grantor &&
    (spell.granted || !!preparedFor(spell, featureGranted));
  const mark = <Tag>{grantor ?? (spell.prepared ? "Prepared" : "Known")}</Tag>;
  if (!spell.resolved) {
    return (
      <ListRow
        name={spell.name}
        source={spell.source}
        chips={
          <>
            {classTag}
            {mark}
            <NotFoundTag
              characterId={characterId}
              homebrew={spell.source === undefined}
              renamed={renamedAt(`spells[${index}].ref`)}
            />
          </>
        }
        remove={remove}
      />
    );
  }
  return (
    <ListRow
      name={spell.name}
      source={spell.source}
      chips={
        <>
          <Tag>{schoolName(spell.school)}</Tag>
          <SpellDamageChips spell={spell} characterLevel={characterLevel} />
          {classTag}
          {!preparable && !alwaysPrepared && mark}
          {spell.cost && <Tag>{`${spell.cost.amount} ${spell.cost.resource}`}</Tag>}
          {spell.concentration && <Tag>Concentration</Tag>}
          {spell.ritual && <Tag>Ritual</Tag>}
        </>
      }
      remove={remove}
      preview={firstLine(spell.entries)}
      controls={
        <>
          {alwaysPrepared ? (
            <AlwaysPrepared
              name={spell.name}
              source={preparedFor(spell, featureGranted)?.ref.name}
            />
          ) : (
            preparable && (
              <PreparedToggle
                name={spell.name}
                prepared={spell.prepared}
                onChange={onPrepare}
                busy={busy}
              />
            )
          )}
          <LockedCast
            characterId={characterId}
            name={spell.name}
            spell={{ caster, components: spell.components, waiveMaterials: waiveComponents }}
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
          {summon}
        </>
      }
      detail={{
        meta: (
          <span className="flex flex-wrap gap-x-3">
            <SpellFact label="Casting time" value={castingTime(spell.time)} />
            <SpellFact label="Range" value={spellRange(spell.range)} />
            <SpellFact label="Components" value={spellComponents(spell.components)} />
            <SpellFact label="Duration" value={spellDuration(spell.duration)} />
          </span>
        ),
        footer: spell.homebrewId && (
          <EditHomebrewButton collection="spells" id={spell.homebrewId} />
        ),
        children: (
          <RollingSpell value={spell.name}>
            <RulesEntries entries={spell.entries} />
          </RollingSpell>
        ),
      }}
    />
  );
}
