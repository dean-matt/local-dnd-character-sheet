import {
  type CharacterDefinition,
  type CharacterDerived,
  characterDerivedSchema,
  derivedValue,
  effectsOnRoll,
} from "@dnd/character";
import { useConditionEffects } from "../../../hooks/useConditionEffects.ts";
import { Card } from "../../Card.tsx";
import { DerivedValue } from "../DerivedValue.tsx";
import { RollEffectChip } from "../RollEffectChip.tsx";
import { FormMark } from "./FormMark.tsx";
import { SpeedValue } from "./SpeedValue.tsx";
import { StatTile } from "./StatTile.tsx";

const COMBAT_LABEL_CLASS = "text-chip tracking-[0.06em]";

export function CombatStats({
  characterId,
  definition,
  derived,
  form,
}: {
  characterId: string;
  definition: CharacterDefinition;
  derived: CharacterDerived;
  /** A form whose numbers `derived` holds, with the character's own block they stand in for. */
  form?: { name: string; own: CharacterDerived } | undefined;
}) {
  const from = (field: "proficiencyBonus" | "armorClass" | "initiative") =>
    form && { form: form.name, own: form.own[field] };
  const mark = form && <FormMark form={form.name} />;
  const conditions = useConditionEffects(characterId, definition, "initiative");
  const initiative = effectsOnRoll([...derivedValue(derived.rollEffects), ...conditions], {
    roll: "initiative",
  });
  return (
    <Card title="Combat">
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatTile label="Prof." name="Proficiency Bonus" labelClassName={COMBAT_LABEL_CLASS}>
          <span className="flex items-center gap-1">
            <DerivedValue
              named
              name="Proficiency Bonus"
              value={derived.proficiencyBonus}
              overrideKey="proficiencyBonus"
              schema={characterDerivedSchema.shape.proficiencyBonus.shape.computed}
              from={from("proficiencyBonus")}
            />
            {mark}
          </span>
        </StatTile>
        <StatTile label="AC" name="Armor Class" labelClassName={COMBAT_LABEL_CLASS}>
          <span className="flex items-center gap-1">
            <DerivedValue
              named
              name="Armor Class"
              value={derived.armorClass}
              format={String}
              overrideKey="armorClass"
              from={from("armorClass")}
            />
            {mark}
          </span>
        </StatTile>
        <StatTile label="Init." name="Initiative" labelClassName={COMBAT_LABEL_CLASS}>
          <span className="flex items-center gap-1">
            <DerivedValue
              named
              name="Initiative"
              value={derived.initiative}
              overrideKey="initiative"
              from={from("initiative")}
            />
            {mark}
          </span>
          <RollEffectChip roll="Initiative" effects={initiative} />
        </StatTile>
        <StatTile label="Speed" name="Speed" labelClassName={COMBAT_LABEL_CLASS}>
          <span className="flex items-center gap-1">
            <SpeedValue
              characterId={characterId}
              definition={definition}
              derived={derived}
              from={form && { form: form.name, own: form.own.speed }}
            />
            {mark}
          </span>
        </StatTile>
      </dl>
    </Card>
  );
}
