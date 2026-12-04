import { type CharacterDefinition, entryKey } from "@dnd/character";
import { type FeatOffers, heldFrom } from "../lib/originFeats.ts";
import { searchHitKey } from "../lib/searchHitKey.ts";
import { FormField } from "./FormField.tsx";
import { Select } from "./Select.tsx";

/**
 * The feat the race or subrace grants, asked where it offers a choice and noted where it
 * grants one outright. A select, not pills, since `Custom Lineage` (TCE) offers every feat.
 */
export function RaceFeatChoice({
  feats,
  offers,
  onChoose,
}: {
  feats: CharacterDefinition["feats"];
  offers: FeatOffers | undefined;
  onChoose: (key: string) => void;
}) {
  if (!offers || offers.options.length === 0) return null;
  const [only] = offers.options;
  if (offers.fixed) return <p className="text-muted text-row">Race feat: {only?.name}</p>;
  const [held] = heldFrom(feats, "race");
  const heldKey = held && entryKey(held.ref);
  return (
    <FormField label="Race feat">
      {(control) => (
        <Select
          {...control}
          options={[
            { value: "", label: "Choose a feat" },
            ...offers.options.map((row) => ({ value: searchHitKey(row), label: row.name })),
          ]}
          value={
            heldKey && offers.options.some((row) => searchHitKey(row) === heldKey) ? heldKey : ""
          }
          onChange={onChoose}
        />
      )}
    </FormField>
  );
}
