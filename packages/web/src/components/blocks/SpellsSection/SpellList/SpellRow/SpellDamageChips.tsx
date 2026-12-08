import type { SheetSpell } from "@dnd/catalog";
import { spellDamageDice } from "@dnd/character";
import { spellDamageParts } from "../../../../../lib/spellDamageParts.ts";
import { Tag } from "../../../../Tag.tsx";

/** A cantrip shows the dice and beams for `characterLevel`. */
export function SpellDamageChips({
  spell,
  characterLevel,
}: {
  spell: Extract<SheetSpell, { resolved: true }>;
  characterLevel: number;
}) {
  const dice = spellDamageDice(spell, spell.level, characterLevel);
  return spellDamageParts(spell, dice, characterLevel).map((part) => <Tag key={part}>{part}</Tag>);
}
