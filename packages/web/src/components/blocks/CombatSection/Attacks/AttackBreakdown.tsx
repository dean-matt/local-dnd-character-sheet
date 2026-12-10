import { characterDerivedSchema } from "@dnd/character";
import type { Attack } from "../../attack.ts";
import { DerivedBreakdown } from "../../DerivedBreakdown.tsx";
import { signed } from "../../signed.ts";

const critSchema = characterDerivedSchema.shape.attacks.element.shape.critThreshold.shape.computed;

/**
 * What a weapon row's info button opens: the terms and overrides of its attack bonus, its damage
 * modifier and its critical threshold. `overrideKey` is the weapon's own key, which each field's
 * path extends; without one it offers no override.
 */
export function AttackBreakdown({
  name,
  attack: { attackBonus, damage, critThreshold },
  overrideKey,
}: {
  name: string;
  attack: Pick<Attack, "attackBonus" | "damage" | "critThreshold">;
  overrideKey: string | undefined;
}) {
  return (
    <div className="flex flex-col gap-2">
      <section className="flex flex-col gap-1">
        <h4 className="font-semibold">Attack bonus</h4>
        <DerivedBreakdown
          name={`${name} attack bonus`}
          value={attackBonus}
          format={signed}
          overrideKey={overrideKey && `${overrideKey}.attackBonus`}
        />
      </section>
      {damage && (
        <section className="flex flex-col gap-1">
          <h4 className="font-semibold">Damage modifier</h4>
          <DerivedBreakdown
            name={`${name} damage modifier`}
            value={damage.modifier}
            format={signed}
            overrideKey={overrideKey && `${overrideKey}.damage.modifier`}
          />
        </section>
      )}
      <section className="flex flex-col gap-1">
        <h4 className="font-semibold">Critical hit on</h4>
        <DerivedBreakdown
          name={`${name} critical hit threshold`}
          value={critThreshold}
          format={String}
          overrideKey={overrideKey && `${overrideKey}.critThreshold`}
          schema={critSchema}
        />
      </section>
    </div>
  );
}
