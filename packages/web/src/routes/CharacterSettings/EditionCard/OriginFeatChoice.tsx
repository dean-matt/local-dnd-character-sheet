import { FormField } from "../../../components/FormField.tsx";
import { Select } from "../../../components/Select.tsx";
import type { OfferedFeat } from "../../../lib/improvementFeats.ts";
import type { Origin } from "../../../lib/originFeats.ts";
import { searchHitKey } from "../../../lib/searchHitKey.ts";

export interface OriginFeatChoiceProps {
  origin: Origin;
  options: readonly OfferedFeat[];
  value: OfferedFeat | undefined;
  onChange: (feat: OfferedFeat | undefined) => void;
}

/** The feat a new background, race or subrace offers a choice of, where the character holds none of them. */
export function OriginFeatChoice({ origin, options, value, onChange }: OriginFeatChoiceProps) {
  return (
    <FormField label={`Feat, which the new ${origin} offers`}>
      {(control) => (
        <Select
          {...control}
          options={[
            { value: "", label: "Choose a feat" },
            ...options.map((feat) => ({ value: searchHitKey(feat), label: feat.name })),
          ]}
          value={value ? searchHitKey(value) : ""}
          onChange={(next) => onChange(options.find((feat) => searchHitKey(feat) === next))}
        />
      )}
    </FormField>
  );
}
