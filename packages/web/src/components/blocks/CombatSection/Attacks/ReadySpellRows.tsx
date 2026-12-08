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
    <tr key={`level-${level}`} className="border-border border-t">
      <th
        scope="colgroup"
        colSpan={5}
        className="px-0.5 pt-2 pb-0.5 text-left font-semibold text-label text-muted uppercase tracking-label"
      >
        {levelLabel(level)}
      </th>
    </tr>,
    ...spells
      .filter((spell) => spell.level === level)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((spell) => <SpellAttackRow key={spells.indexOf(spell)} spell={spell} {...row} />),
  ]);
}
