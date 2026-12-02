import type { ContentRef } from "@dnd/character";
import { formKey, type SummonSpell } from "../../../../lib/summonForms.ts";
import { FormField } from "../../../FormField.tsx";
import { Select } from "../../../Select.tsx";

/** The summoning spell, the level it is cast at, and the creature it summons. */
export function SummonSpellFields({
  castable,
  spell,
  level,
  forms,
  loading,
  creature,
  onSpell,
  onLevel,
  onForm,
}: {
  castable: SummonSpell[];
  spell: SummonSpell;
  level: number;
  forms: ContentRef[];
  loading: boolean;
  creature: ContentRef | undefined;
  onSpell: (key: string) => void;
  onLevel: (level: number) => void;
  onForm: (key: string) => void;
}) {
  return (
    <>
      <FormField label="Spell">
        {(control) => (
          <Select
            {...control}
            options={castable.map((each) => ({
              value: formKey(each),
              label: `${each.name} (${each.source})`,
            }))}
            value={formKey(spell)}
            onChange={onSpell}
          />
        )}
      </FormField>
      {spell.level > 0 && (
        <FormField label="Cast at level">
          {(control) => (
            <Select
              {...control}
              options={Array.from({ length: 10 - spell.level }, (_, at) => {
                const value = String(spell.level + at);
                return { value, label: value };
              })}
              value={String(level)}
              onChange={(next) => onLevel(Number(next))}
            />
          )}
        </FormField>
      )}
      {loading && <p className="text-muted text-row">Loading creatures…</p>}
      {!loading && !creature && (
        <p className="text-muted text-row">
          The catalog has no stat block for {spell.name}. Choose Any monster instead.
        </p>
      )}
      {!loading && creature && (
        <FormField label="Creature">
          {(control) => (
            <Select
              {...control}
              options={forms.map((form) => ({
                value: formKey(form),
                label: form.name,
                hint: form.source,
              }))}
              value={formKey(creature)}
              onChange={onForm}
            />
          )}
        </FormField>
      )}
    </>
  );
}
