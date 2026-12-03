import { type EntryRef, entryKey } from "@dnd/character";
import { FormField } from "../../../components/FormField.tsx";
import { Select } from "../../../components/Select.tsx";
import { type SubraceItem, subraceLabel, subraceRef } from "../../../lib/subraceItems.ts";

export interface RequiredSubraceProps {
  /** The edition the new race is printed in, as the sheet labels it. */
  edition: string;
  subraces: readonly SubraceItem[];
  value: EntryRef | undefined;
  onChange: (subrace: EntryRef | undefined) => void;
}

/** The subrace a new race requires where the character holds none. */
export function RequiredSubrace({ edition, subraces, value, onChange }: RequiredSubraceProps) {
  return (
    <FormField label={`Subrace, which the ${edition} race requires`}>
      {(control) => (
        <Select
          {...control}
          options={[
            { value: "", label: "Choose a subrace" },
            ...subraces.map((item) => ({
              value: entryKey(subraceRef(item)),
              label: subraceLabel(item),
            })),
          ]}
          value={value ? entryKey(value) : ""}
          onChange={(next) => {
            const item = subraces.find((each) => entryKey(subraceRef(each)) === next);
            onChange(item && subraceRef(item));
          }}
        />
      )}
    </FormField>
  );
}
