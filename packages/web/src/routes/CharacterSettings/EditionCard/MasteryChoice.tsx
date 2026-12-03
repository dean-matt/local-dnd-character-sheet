import { type ContentRef, refKey } from "@dnd/character";
import { CatalogPicker } from "../../../components/CatalogPicker/CatalogPicker.tsx";
import { PILL } from "../../../lib/chipStyles.ts";
import { masteryRefusal } from "../../../lib/weaponMastery.ts";

export interface MasteryChoiceProps {
  /** How many kinds of weapon the new classes' Weapon Mastery masters. */
  limit: number;
  value: readonly ContentRef[];
  onChange: (masteries: ContentRef[]) => void;
}

/**
 * The weapons a 2024 class's Weapon Mastery masters, as many as the classes allow. A pick past
 * the limit, left where a class change in the dialog lowered it, is reported for removal.
 */
export function MasteryChoice({ limit, value, onChange }: MasteryChoiceProps) {
  if (limit === 0 && value.length === 0) return null;
  return (
    <section className="flex flex-col gap-1.5">
      <h3 className="font-semibold text-row">
        Weapon Mastery: {value.length} of {limit} chosen
      </h3>
      {value.length > limit && (
        <p role="status" className="text-error text-row">
          Over the limit: remove {value.length - limit} to match what the classes allow.
        </p>
      )}
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {value.map((kind) => (
            <li key={refKey(kind)} className={`${PILL} flex items-center gap-1.5`}>
              {kind.name}
              <button
                type="button"
                aria-label={`Remove ${kind.name} from Weapon Mastery`}
                onClick={() => onChange(value.filter((each) => refKey(each) !== refKey(kind)))}
                className="text-muted hover:text-ink"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      {value.length < limit && (
        <CatalogPicker
          label="Choose a weapon to master"
          edition="one"
          type="item"
          filters={{ kind: "melee,ranged" }}
          unavailableReason={masteryRefusal(value)}
          onPick={(ref) => "name" in ref && onChange([...value, ref])}
        />
      )}
    </section>
  );
}
