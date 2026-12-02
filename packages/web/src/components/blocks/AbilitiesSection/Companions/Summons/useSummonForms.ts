import { useCharacterFeatures } from "../../../../../hooks/useCharacterFeatures.ts";
import { useCharacterSpells } from "../../../../../hooks/useCharacterSpells.ts";
import { useResolvedRefs } from "../../../../../hooks/useResolvedRefs.ts";
import { useSummons } from "../../../../../hooks/useSummons.ts";
import type { SummonSpell } from "./summonForms.ts";
import { formKey, taggedForms } from "./summonForms.ts";

/**
 * The catalog creatures `spell` summons: the stat blocks that name it, then the creatures its
 * text tags, homebrew left out. `loading` holds until both reads settle.
 */
export function useSummonForms(characterId: string, spell: SummonSpell | undefined) {
  const spells = useCharacterSpells(characterId).data?.spells ?? [];
  const features = useCharacterFeatures(characterId, undefined).data;
  const sheetSpell =
    spell && spells.find((each) => each.name === spell.name && each.source === spell.source);
  const tagged = useResolvedRefs(taggedForms(sheetSpell, features));
  const summoned = useSummons(spell ? { name: spell.name, source: spell.source } : null);
  const forms = [
    ...(summoned.data?.items ?? []),
    ...(tagged.data ?? []).flatMap((row) =>
      row && !row.path?.startsWith("/homebrew/") ? [{ name: row.name, source: row.source }] : [],
    ),
  ].filter((form, at, all) => all.findIndex((each) => formKey(each) === formKey(form)) === at);
  return { forms, loading: spell !== undefined && (summoned.isPending || tagged.isLoading) };
}
