import type { SheetSpell } from "@dnd/catalog";
import {
  type CharacterRecord,
  type ContentRef,
  entryKey,
  optionSpellChoice,
  refKey,
  spellReaches,
} from "@dnd/character";
import { useCharacterDerived } from "../../../hooks/useCharacterDerived.ts";
import { useCharacterSpells } from "../../../hooks/useCharacterSpells.ts";
import { useHeldSave } from "../../../hooks/useHeldSave.ts";
import { withCastingOrigin } from "../../../lib/spellCaster.ts";
import { FormField } from "../../FormField.tsx";
import { Select } from "../../Select.tsx";

type Known = Extract<SheetSpell, { resolved: true }> & { source: string };

/**
 * The spell one taking of an option improves, where the option has the player choose one each
 * time it is taken, as `Agonizing Blast` (XPHB) does: the character's own spells that deal
 * damage and that the option reaches, less those another taking of it chose. `index` is the
 * taking's place in `optionalFeatures`. Saved as soon as it is chosen.
 */
export function OptionSpellChoice({
  character,
  index,
}: {
  character: CharacterRecord;
  index: number;
}) {
  const { optionalFeatures } = character.definition;
  const entry = optionalFeatures[index];
  const filter = entry && optionSpellChoice(entry.ref);
  const spells = useCharacterSpells(character.id).data?.spells;
  const derived = useCharacterDerived(character.id).data;
  const name = entry && "name" in entry.ref ? entry.ref.name : "Option";
  const noun = filter?.cantrip ? "cantrip" : "spell";
  const write = useHeldSave(character.id, `${name} ${noun}`);
  if (!entry || !filter) return null;

  const sameOption = (pick: (typeof optionalFeatures)[number]) =>
    entryKey(pick.ref) === entryKey(entry.ref);
  const elsewhere = new Set(
    optionalFeatures.flatMap((pick, at) =>
      at !== index && sameOption(pick) && pick.spell ? [refKey(pick.spell)] : [],
    ),
  );
  const offered = (spells ?? []).filter(
    (spell): spell is Known =>
      spell.resolved &&
      spell.source !== undefined &&
      spell.damageDice !== undefined &&
      !spell.fromItem &&
      !spell.fromGrantor &&
      derived !== undefined &&
      spellReaches(filter, withCastingOrigin(derived, spell), spell.level) &&
      !elsewhere.has(refKey({ name: spell.name, source: spell.source })),
  );
  const takings = optionalFeatures.filter(sameOption);
  const label =
    takings.length > 1
      ? `${name} ${noun} ${takings.indexOf(entry) + 1} of ${takings.length}`
      : `${name} ${noun}`;
  const options = offered.map(({ name, source }) => ({
    value: refKey({ name, source }),
    label: name,
  }));
  const chosen = entry.spell;
  if (chosen && !options.some((option) => option.value === refKey(chosen))) {
    options.unshift({ value: refKey(chosen), label: chosen.name });
  }

  const choose = (value: string) => {
    const spell = offered.find(
      (each) => refKey({ name: each.name, source: each.source }) === value,
    );
    if (!spell) return;
    const ref: ContentRef = { name: spell.name, source: spell.source };
    write(`optionSpell|${index}`, (latest) => ({
      ...latest,
      optionalFeatures: latest.optionalFeatures.map((pick, at) =>
        // The row's position comes from the features query, which lags an add or a removal,
        // so a write lands only on the taking the row was drawn for.
        at === index && sameOption(pick) ? { ...pick, spell: ref } : pick,
      ),
    }));
  };

  return (
    <FormField label={label} labelHidden>
      {(control) => (
        <Select
          {...control}
          title={noun === "cantrip" ? "Cantrip" : "Spell"}
          options={options}
          value={chosen ? refKey(chosen) : `Choose a ${noun}`}
          onChange={choose}
        />
      )}
    </FormField>
  );
}
