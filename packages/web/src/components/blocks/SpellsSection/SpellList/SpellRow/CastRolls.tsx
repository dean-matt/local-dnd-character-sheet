import { useRolling } from "../../../../../hooks/useRolling.ts";
import { signed } from "../../../signed.ts";

type Offer = {
  key: string;
  source: string;
  bonus: number;
  dice: string | null;
  offer: string | null;
};

/**
 * The roll choices of the cast dialog: whether a healing or temporary hit point spell lands on
 * the character, which rolls it; whether to roll the spell's dice; and the bonuses a feature offers
 * for that roll, each taken where the player says its condition holds.
 */
export function CastRolls({
  rolls,
  rollsLabel,
  selfEffect,
  offers,
  roll,
  self,
  taken,
  onRoll,
  onSelf,
  onTaken,
}: {
  rolls: boolean;
  rollsLabel: string;
  selfEffect: "heal" | "tempHp" | undefined;
  offers: readonly Offer[];
  roll: boolean;
  self: boolean;
  taken: string[];
  onRoll: (roll: boolean) => void;
  onSelf: (self: boolean) => void;
  onTaken: (taken: string[]) => void;
}) {
  const rollable = useRolling();
  const rolling = roll || self;
  // Rolling off leaves only the bonuses to the healing that lands on the character.
  const shown = rollable ? offers : offers.filter(({ key }) => key.startsWith("healing|"));
  return (
    <>
      {selfEffect && (
        <label className="flex items-center gap-2 text-row">
          <input type="checkbox" checked={self} onChange={() => onSelf(!self)} />
          {selfEffect === "heal" ? "Heal me" : "Give me the temporary hit points"}
        </label>
      )}
      {rolls && rollable && (
        <label className="flex items-center gap-2 text-row">
          <input type="checkbox" checked={rolling} disabled={self} onChange={() => onRoll(!roll)} />
          {rollsLabel}
        </label>
      )}
      {rolls &&
        (rollable ? rolling : self) &&
        shown.map(({ key, source, bonus, dice, offer }) => (
          <label key={key} className="flex items-start gap-2 text-row">
            <input
              type="checkbox"
              className="mt-1"
              checked={taken.includes(key)}
              aria-label={`${source} ${[dice, bonus === 0 ? undefined : signed(bonus)].filter(Boolean).join("")}, ${offer}`}
              onChange={(event) =>
                onTaken(event.target.checked ? [...taken, key] : taken.filter((k) => k !== key))
              }
            />
            <span>
              {source} {dice ?? signed(bonus)}
              <span className="block text-muted text-label">{offer}</span>
            </span>
          </label>
        ))}
    </>
  );
}
