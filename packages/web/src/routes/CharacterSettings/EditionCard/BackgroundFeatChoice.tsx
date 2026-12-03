import { FormField } from "../../../components/FormField.tsx";
import { Select } from "../../../components/Select.tsx";
import type { OfferedFeat } from "../../../lib/improvementFeats.ts";
import { searchHitKey } from "../../../lib/searchHitKey.ts";

export interface BackgroundFeatChoiceProps {
  options: readonly OfferedFeat[];
  value: OfferedFeat | undefined;
  onChange: (feat: OfferedFeat | undefined) => void;
}

/** The feat a new background offers a choice of, where the character holds none of them. */
export function BackgroundFeatChoice({ options, value, onChange }: BackgroundFeatChoiceProps) {
  return (
    <FormField label="Feat, which the new background offers">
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
