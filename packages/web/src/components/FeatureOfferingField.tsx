import { type ContentRef, refKey } from "@dnd/character";
import { useDisabledSources } from "../hooks/useDisabledSources.ts";
import { shownOptions } from "../lib/featureChoices.ts";
import type { FeatureOffering } from "../lib/featureOfferings.ts";
import { FormField } from "./FormField.tsx";
import { Select } from "./Select.tsx";

/**
 * The option taken from a feature that offers a choice of the features beside it, held in a
 * draft until it is saved. An option from a source the reader turned off stays hidden unless
 * it is the one taken.
 */
export function FeatureOfferingField({
  offering,
  taken,
  onChoose,
}: {
  offering: FeatureOffering;
  taken: ContentRef | undefined;
  onChoose: (option: ContentRef) => void;
}) {
  const disabled = useDisabledSources();
  return (
    <FormField label={offering.feature.name}>
      {(control) => (
        <Select
          {...control}
          options={shownOptions(offering.options, taken, disabled).map((each) => ({
            value: refKey(each),
            label: each.name,
          }))}
          value={taken ? refKey(taken) : "Choose one"}
          onChange={(value) => {
            const each = offering.options.find((one) => refKey(one) === value);
            if (each) onChoose(each);
          }}
        />
      )}
    </FormField>
  );
}
