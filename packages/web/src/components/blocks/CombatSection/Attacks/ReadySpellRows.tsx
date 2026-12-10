import type { SheetSpell } from "@dnd/catalog";
import type { ComponentProps } from "react";
import { levelLabel } from "../../../../lib/spellLevel.ts";
import { SpellAttackRow } from "./SpellAttackRow.tsx";

type Spell = Extract<SheetSpell, { resolved: true }>;

/** `spells` as attack rows under a heading row for each level, cantrips first, by name within a level. */
export function ReadySpellRows({
  spells,
  ...row
}: { spells: readonly Spell[] } & Omit<ComponentProps<typeof SpellAttackRow>, "spell">) {
  const levels = [...new Set(spells.map(({ level }) => level))].sort((a, b) => a - b);
  return levels.map((level) => [
    <tbody key={`level-${level}`}>
      <tr className="border-border border-t">
        <td colSpan={4} className="px-0.5 pt-2 pb-0.5">
          <h4 className="font-semibold text-label text-muted uppercase tracking-label">
            {levelLabel(level)}
          </h4>
        </td>
      </tr>
    </tbody>,
    ...spells
      .filter((spell) => spell.level === level)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((spell) => <SpellAttackRow key={spells.indexOf(spell)} spell={spell} {...row} />),
  ]);
}
