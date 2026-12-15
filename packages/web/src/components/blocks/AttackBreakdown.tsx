import { characterDerivedSchema, type RollEffectEntry } from "@dnd/character";
import { OptionsColumn } from "../OptionsColumn.tsx";
import { TermList } from "../TermList.tsx";
import type { Attack } from "./attack.ts";
import { RollBreakdown } from "./RollBreakdown.tsx";
import { signed } from "./signed.ts";

const critSchema = characterDerivedSchema.shape.attacks.element.shape.critThreshold.shape.computed;

/**
 * What a weapon attack's info buttons and an inventory item's attack chips open, as a
 * `RollBreakdown`: for the `attack`, columns for its attack bonus and critical threshold, with the
 * advantage and disadvantage on the roll, `effects`, and their sources as a Roll mode column; for
 * the `damage`, a column for the `dice` the roll throws before a critical hit, each with where it
 * comes from, then one for its damage modifier.
 * `overrideKey` is the weapon's own key, which each field's path extends; without one it offers
 * no override.
 */
export function AttackBreakdown({
  name,
  attack: { attackBonus, damage, critThreshold },
  overrideKey,
  part,
  effects = [],
  dice,
}: {
  name: string;
  part: "attack" | "damage";
  /** The damage roll's dice, all told, and each part with its source. */
  dice?: { total: string; parts: readonly { label: string; value: string }[] };
  attack: Pick<Attack, "attackBonus" | "damage" | "critThreshold">;
  overrideKey: string | undefined;
  effects?: readonly RollEffectEntry[];
}) {
  if (part === "damage")
    return (
      damage && (
        <RollBreakdown
          lead={
            dice && (
              <OptionsColumn
                title="Damage dice"
                figure={<span className="font-bold text-number">{dice.total}</span>}
              >
                <TermList terms={dice.parts} />
              </OptionsColumn>
            )
          }
          columns={[
            {
              title: "Damage modifier",
              name: `${name} damage modifier`,
              value: damage.modifier,
              format: signed,
              overrideKey: overrideKey && `${overrideKey}.damage.modifier`,
            },
          ]}
          effects={[]}
        />
      )
    );
  return (
    <RollBreakdown
      columns={[
        {
          title: "Attack bonus",
          name: `${name} attack bonus`,
          value: attackBonus,
          format: signed,
          overrideKey: overrideKey && `${overrideKey}.attackBonus`,
        },
        {
          title: "Critical hit on",
          name: `${name} critical hit threshold`,
          value: critThreshold,
          format: String,
          overrideKey: overrideKey && `${overrideKey}.critThreshold`,
          schema: critSchema,
        },
      ]}
      effects={effects}
    />
  );
}
