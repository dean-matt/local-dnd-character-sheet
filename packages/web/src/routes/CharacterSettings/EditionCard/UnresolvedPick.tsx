import {
  type CharacterDefinition,
  type EditionChoice,
  type EditionPick,
  type EditionPickType,
  entryKey,
} from "@dnd/character";
import { useState } from "react";
import { CatalogPicker } from "../../../components/CatalogPicker/CatalogPicker.tsx";
import { FormField } from "../../../components/FormField.tsx";
import { Select } from "../../../components/Select.tsx";
import { EDITION_LABELS } from "../../../lib/editionLabels.ts";
import { type SubraceItem, subraceLabel, subraceRef } from "../../../lib/subraceItems.ts";
import { PICK_LABEL } from "./pickLabels.ts";

/** The `/search` type a replacement is picked from; a subrace is picked from its race's list instead. */
const SEARCH_TYPE: Record<Exclude<EditionPickType, "subrace">, string> = {
  class: "class",
  subclass: "subclass",
  race: "race",
  background: "background",
  feat: "feat",
  optionalFeature: "optfeature",
  spell: "spell",
  item: "item",
  skill: "skill",
  language: "language",
};

/** A character cannot go without one of these, so the player replaces it and never removes it. */
const REQUIRED = new Set<EditionPickType>(["class", "race", "background"]);

const LINK = "text-muted text-row underline hover:text-ink";

export interface UnresolvedPickProps {
  pick: EditionPick;
  edition: CharacterDefinition["edition"];
  /** The subraces the new race offers, for a subrace pick. */
  subraces: readonly SubraceItem[];
  onChoose: (choice: EditionChoice) => void;
}

/**
 * One pick the other edition prints no counterpart for, with a way to replace it from that
 * edition's rows and, where the character can go without it, to remove it. A subclass is
 * replaced from the subclasses of its class alone.
 */
export function UnresolvedPick({ pick, edition, subraces, onChoose }: UnresolvedPickProps) {
  const [replacing, setReplacing] = useState(false);
  const name = `${pick.ref.name} (${pick.ref.source})`;
  const label = `${PICK_LABEL[pick.type]}: ${name}`;

  return (
    <li className="flex flex-col gap-1.5 rounded-control bg-subtle px-3 py-2">
      <p className="text-row">
        <span className="font-semibold">{label}</span>{" "}
        <span className="text-muted">has no {EDITION_LABELS[edition]} counterpart.</span>
      </p>
      {replacing &&
        (pick.type === "subrace" ? (
          <FormField label={`Replace ${name}`}>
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
                value=""
                onChange={(value) => {
                  const item = subraces.find((each) => entryKey(subraceRef(each)) === value);
                  if (item) onChoose(subraceRef(item));
                }}
              />
            )}
          </FormField>
        ) : (
          <CatalogPicker
            label={`Replace ${name}`}
            edition={edition}
            type={SEARCH_TYPE[pick.type]}
            focusOnMount
            unavailableReason={(hit) =>
              pick.type === "subclass" &&
              "parent" in hit &&
              hit.parent?.name.toLowerCase() !== pick.parent?.toLowerCase()
                ? `Not a ${pick.parent} subclass`
                : undefined
            }
            onPick={(ref) => onChoose(ref)}
          />
        ))}
      <div className="flex gap-3">
        {(pick.type !== "subrace" || subraces.length > 0) && (
          <button type="button" onClick={() => setReplacing(!replacing)} className={LINK}>
            {replacing ? "Cancel" : `Replace ${pick.ref.name}`}
          </button>
        )}
        {!REQUIRED.has(pick.type) && (
          <button type="button" onClick={() => onChoose(null)} className={LINK}>
            Remove {pick.ref.name}
          </button>
        )}
      </div>
    </li>
  );
}
