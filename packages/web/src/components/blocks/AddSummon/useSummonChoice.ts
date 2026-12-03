import type { ContentRef } from "@dnd/character";
import { useState } from "react";
import { useCharacterSpells } from "../../../hooks/useCharacterSpells.ts";
import { formKey, summonSpells } from "../../../lib/summonForms.ts";
import { useSummonForms } from "./useSummonForms.ts";

/**
 * What a summoning dialog picks: by one of the character's summoning spells, at a level no lower than
 * its own, one of the creatures it summons; or a catalog monster picked. A spell is the start
 * where the character casts one: `start` where it is one of them, else the first, cast at
 * `startLevel` where given.
 */
export function useSummonChoice(characterId: string, start?: ContentRef, startLevel?: number) {
  const castable = summonSpells(useCharacterSpells(characterId).data?.spells ?? []);
  const [mode, setMode] = useState<"spell" | "monster">();
  const [spellKey, setSpellKey] = useState(start && formKey(start));
  const [cast, setCast] = useState(startLevel);
  const [picked, setPicked] = useState<string>();
  const [monster, setMonster] = useState<ContentRef>();
  const bySpell = (mode ?? (castable.length > 0 ? "spell" : "monster")) === "spell";
  const spell = bySpell
    ? (castable.find((each) => formKey(each) === spellKey) ?? castable[0])
    : undefined;
  const level = spell && Math.max(cast ?? spell.level, spell.level);
  const { forms, loading } = useSummonForms(characterId, spell);
  const creature = bySpell ? (forms.find((form) => formKey(form) === picked) ?? forms[0]) : monster;
  return {
    castable,
    bySpell,
    spell,
    level,
    forms,
    loading,
    creature,
    monster,
    set: {
      mode: (next: string) => setMode(next === "spell" ? "spell" : "monster"),
      spell: (next: string) => {
        setSpellKey(next);
        setCast(undefined);
        setPicked(undefined);
      },
      level: setCast,
      form: setPicked,
      monster: setMonster,
    },
  };
}
