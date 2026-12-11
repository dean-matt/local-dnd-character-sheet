import { characterDerivedSchema, type RollEffectEntry } from "@dnd/character";
import type { Attack } from "../../attack.ts";
import { DerivedBreakdown } from "../../DerivedBreakdown.tsx";
import { RollBreakdown } from "../../RollBreakdown.tsx";
import { signed } from "../../signed.ts";

const critSchema = characterDerivedSchema.shape.attacks.element.shape.critThreshold.shape.computed;

/**
 * What a weapon row's info buttons open: for the `attack`, the terms and overrides of its attack
 * bonus and critical threshold; for the `damage`, those of its damage modifier. `overrideKey` is
 * the weapon's own key, which each field's path extends; without one it offers no override.
 * The attack part is a `RollBreakdown`, with the advantage and disadvantage on the roll, `effects`,
 * and their sources as its Roll mode column.
 */
export function AttackBreakdown({
  name,
  attack: { attackBonus, damage, critThreshold },
  overrideKey,
  part,
  effects = [],
}: {
  name: string;
  part: "attack" | "damage";
  attack: Pick<Attack, "attackBonus" | "damage" | "critThreshold">;
  overrideKey: string | undefined;
  effects?: readonly RollEffectEntry[];
}) {
  if (part === "damage")
    return (
      damage && (
        <DerivedBreakdown
          name={`${name} damage modifier`}
          value={damage.modifier}
          format={signed}
          overrideKey={overrideKey && `${overrideKey}.damage.modifier`}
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
