import type { CharacterDefinition } from "@dnd/character";
import { useEffect } from "react";
import { useFormContext } from "react-hook-form";
import { RaceFeatChoice } from "../../components/RaceFeatChoice.tsx";
import { withOriginFeat, withOriginPick } from "../../lib/originFeats.ts";
import { searchHitKey } from "../../lib/searchHitKey.ts";
import { setRefValue } from "../../lib/setRefValue.ts";
import { useDraftRaceFeat } from "./useDraftRaceFeat.ts";

/**
 * Keeps the race's feat in `feats`: one the race grants outright lands without a question,
 * and one it offers a choice of asks which. Changing the race or subrace takes back the feat
 * the old one granted.
 */
export function RaceFeatField() {
  const { setValue, getValues } = useFormContext<CharacterDefinition>();
  const { feats, grantor, offers } = useDraftRaceFeat();

  // biome-ignore lint/correctness/useExhaustiveDependencies: `offers` is rebuilt each render and `feats` is read fresh, so a sibling field's write in the same commit stands.
  useEffect(() => {
    if (!offers) return;
    const held = getValues("feats") ?? [];
    const next = withOriginFeat(held, "race", grantor, offers);
    if (next !== held) setRefValue(setValue, "feats", next, { shouldDirty: true });
  }, [offers]);

  return (
    <RaceFeatChoice
      feats={feats}
      offers={grantor ? offers : undefined}
      onChoose={(key) => {
        const row = offers?.options.find((each) => searchHitKey(each) === key);
        if (row && grantor)
          setRefValue(setValue, "feats", withOriginPick(getValues("feats") ?? [], grantor, row), {
            shouldDirty: true,
          });
      }}
    />
  );
}
