import { characterDerivedSchema, type RollEffectEntry } from "@dnd/character";
import type { Attack } from "./attack.ts";
import { DamageBreakdown } from "./DamageBreakdown.tsx";
import { DamageDiceColumn } from "./DamageDiceColumn.tsx";
import { RollBreakdown } from "./RollBreakdown.tsx";
import { signed } from "./signed.ts";

const critSchema = characterDerivedSchema.shape.attacks.element.shape.critThreshold.shape.computed;

/**
 * What a weapon attack's info buttons open, on the Attacks card and an inventory row, as a
 * `RollBreakdown`: for the `attack`, columns for its attack bonus and critical threshold, with the
 * advantage and disadvantage on the roll, `effects`, and their sources as a Roll mode column; for
 * the `damage`, a `DamageBreakdown` of the `dice` and the damage modifier; for `all`, the attack's
 * columns, then the damage's.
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
  part: "attack" | "damage" | "all";
  /** The damage roll's dice, all told, and each part with its source. */
  dice?: { total: string; parts: readonly { label: string; value: string }[] };
  attack: Pick<Attack, "attackBonus" | "damage" | "critThreshold">;
  overrideKey: string | undefined;
  effects?: readonly RollEffectEntry[];
}) {
  if (part === "damage")
    return (
      damage && (
        <DamageBreakdown
          name={name}
          {...(dice && { dice })}
          modifier={damage.modifier}
          overrideKey={overrideKey && `${overrideKey}.damage.modifier`}
        />
      )
    );
  const attackColumns = [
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
  ];
  if (part === "attack") return <RollBreakdown columns={attackColumns} effects={effects} />;
  return (
    <RollBreakdown
      lead={dice && <DamageDiceColumn dice={dice} />}
      leadAt={attackColumns.length}
      columns={[
        ...attackColumns,
        ...(damage
          ? [
              {
                title: "Damage modifier",
                name: `${name} damage modifier`,
                value: damage.modifier,
                format: signed,
                overrideKey: overrideKey && `${overrideKey}.damage.modifier`,
              },
            ]
          : []),
      ]}
      effects={effects}
    />
  );
}
