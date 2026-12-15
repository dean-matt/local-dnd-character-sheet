import {
  type CharacterDerived,
  type CharacterRecord,
  characterDerivedSchema,
  derivedValue,
} from "@dnd/character";
import { Lock, TriangleAlert } from "lucide-react";
import { useCharacterInventory } from "../../../hooks/useCharacterInventory.ts";
import { useCharacterState } from "../../../hooks/useCharacterState.ts";
import { Card } from "../../Card.tsx";
import { Popover } from "../../Popover.tsx";
import { DerivedValue } from "../DerivedValue.tsx";
import { LabeledValue } from "../LabeledValue.tsx";
import { NoteColumn } from "../NoteColumn.tsx";

const names = new Intl.ListFormat("en", { style: "long", type: "conjunction" });

/**
 * Attuning is never refused for the count: past the limit the Attuned count turns to
 * the error color with a mark that opens the attuned items, so a table that allows more
 * or a player mid-swap is not blocked. The warning stays inside the row, so the card
 * keeps its height beside the others on the shared row. While a form holds the character, a note
 * says attuned items have no effect while merged.
 */
export function AttunementCard({
  character,
  derived,
}: {
  character: CharacterRecord;
  derived: CharacterDerived;
}) {
  const inventory = useCharacterInventory(character.id);
  const stored = useCharacterState(character.id).data?.state;
  const inForm = Boolean(stored?.polymorph || stored?.wildShape);
  const used = character.definition.inventory.filter((entry) => entry.attuned).length;
  const limit = derivedValue(derived.attunementSlots);
  const attuned = (inventory.data?.items ?? []).filter((item) => item.attuned);
  const over = used > limit;
  const warning = `${used} / ${limit} attuned, over the limit${
    attuned.length > 0 ? `: ${names.format(attuned.map((item) => item.name))}` : ""
  }.`;
  return (
    <Card title="Attunement">
      <div className="flex flex-col gap-0.5">
        <LabeledValue label="Attuned">
          <span className={over ? "inline-flex items-center gap-1 text-error" : undefined}>
            {used}
            {over && (
              <Popover
                trigger={<TriangleAlert aria-hidden="true" size={14} className="block" />}
                triggerLabel="Over the attunement limit"
                label="Over the attunement limit"
                wide
              >
                <NoteColumn
                  title="Over the attunement limit"
                  figure={
                    <span className="font-bold text-error text-number">
                      {used} / {limit}
                    </span>
                  }
                >
                  {attuned.length > 0 && (
                    <ul className="flex flex-col gap-1">
                      {attuned.map((item, index) => (
                        // biome-ignore lint/suspicious/noArrayIndexKey: two attuned copies share a name, and the list never reorders while open.
                        <li key={index}>{item.name}</li>
                      ))}
                    </ul>
                  )}
                  <p className="text-muted">
                    Unattune {used - limit} {used - limit === 1 ? "item" : "items"} to get back
                    under the limit.
                  </p>
                </NoteColumn>
              </Popover>
            )}
          </span>
        </LabeledValue>
        <LabeledValue label="Slots">
          <DerivedValue
            named
            name="Attunement slots"
            value={derived.attunementSlots}
            format={String}
            overrideKey="attunementSlots"
            schema={characterDerivedSchema.shape.attunementSlots.shape.computed}
          />
        </LabeledValue>
        {inForm && (
          <p className="mt-1 inline-flex items-center gap-1 text-label text-secondary">
            <Lock aria-hidden="true" size={11} />
            Attuned items have no effect while merged.
          </p>
        )}
        {/* Kept mounted while empty: a live region added with its text is often not announced. */}
        <span role="status" className="sr-only">
          {over ? warning : null}
        </span>
      </div>
    </Card>
  );
}
