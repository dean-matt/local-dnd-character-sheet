import type { CharacterDerived, HitDie, HitDieCondition } from "@dnd/character";
import { useState } from "react";
import { ResultInput } from "../../../components/ResultInput.tsx";
import { useRolling } from "../../../hooks/useRolling.ts";
import { tryDiceRange, typedResult } from "../../../lib/typedRoll.ts";

/**
 * Where Display has rolling off, the face of a hit die and the total of the extra dice the stated
 * conditions add, typed in place of a roll. While rolling is on it holds nothing and `verb` is
 * Roll.
 */
export function useTypedSpend(derived: CharacterDerived, stated: readonly HitDieCondition[]) {
  const rolling = useRolling();
  const [faces, setFaces] = useState<Record<number, string>>({});
  const [extraText, setExtraText] = useState("");
  const dice = derived.hitDieConditions
    .filter(({ when }) => stated.includes(when))
    .flatMap(({ dice }) => (dice ? [dice] : []))
    .join("+");
  const range = dice === "" ? undefined : tryDiceRange(dice);

  return {
    rolling,
    verb: rolling ? "Roll" : "Spend",
    /** The face and extra dice typed for a spend of `die`, or undefined while either is missing. */
    take(die: HitDie) {
      if (rolling) return undefined;
      const face = typedResult(faces[die] ?? "", 1, die);
      const extra = range ? typedResult(extraText, range.min, range.max) : 0;
      if (face === undefined || extra === undefined) return undefined;
      setFaces({ ...faces, [die]: "" });
      setExtraText("");
      return { face, extra, roll: undefined };
    },
    face: (die: HitDie) =>
      rolling ? null : (
        <ResultInput
          label={`d${die} result`}
          value={faces[die] ?? ""}
          onChange={(face) => setFaces({ ...faces, [die]: face })}
          min={1}
          max={die}
        />
      ),
    extra: () =>
      rolling || !range ? null : (
        <span className="flex items-center gap-2 text-row">
          <ResultInput
            label="Extra dice result"
            value={extraText}
            onChange={setExtraText}
            min={range.min}
            max={range.max}
          />
          Extra dice rolled ({dice})
        </span>
      ),
  };
}
