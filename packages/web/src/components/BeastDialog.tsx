import type { BeastShape } from "@dnd/catalog";
import type { CharacterDefinition } from "@dnd/character";
import { type ReactNode, useState } from "react";
import { type BeastLimits, useBeastShapes } from "../hooks/useBeastShapes.ts";
import { Combobox } from "./Combobox.tsx";
import { FormField } from "./FormField.tsx";
import { Modal } from "./Modal.tsx";
import { ModalEntry } from "./ModalEntry.tsx";

const PRIMARY =
  "min-h-11 rounded-control bg-accent px-3.5 font-semibold text-row text-white hover:bg-accent-hover aria-disabled:cursor-not-allowed aria-disabled:bg-subtle aria-disabled:text-muted";

const SECONDARY =
  "min-h-11 rounded-control px-3.5 font-semibold text-row hover:bg-subtle aria-disabled:cursor-not-allowed aria-disabled:text-muted";

const CR_WORDS: Record<number, string> = { 0.25: "1/4", 0.5: "1/2" };

/** The limits in words: `Medium or smaller, CR 1/4 or lower, no swimming or flying speed`. */
function limitWords({ maxCr, swim, fly, maxSize }: BeastLimits) {
  const barred = [!swim && "swimming", !fly && "flying"].filter(Boolean).join(" or ");
  const size = maxSize && `${maxSize.charAt(0).toUpperCase()}${maxSize.slice(1)} or smaller, `;
  return `${size || ""}CR ${CR_WORDS[maxCr] ?? maxCr} or lower${barred ? `, no ${barred} speed` : ""}`;
}

const shapeKey = (beast: BeastShape) => `${beast.name}|${beast.source}`;

/**
 * The catalog beasts within `limits`, searched by name and one picked from the list, as a Wild
 * Shape use or a beast companion offers them. Typed text that is no pick takes nothing.
 * `confirm` names the button that takes the pick; the caller saves it and closes the dialog once
 * it lands, and `error` says why it did not. `only` narrows the list to the beasts it keeps,
 * `empty` words a list with none, `before` is shown above the search, and a `blocked` reason
 * disables the button.
 */
export function BeastDialog({
  title,
  confirm,
  edition,
  limits,
  busy,
  error,
  only,
  empty = "No beast in the catalog fits these limits.",
  before,
  blocked,
  onChoose,
  onClose,
}: {
  title: string;
  confirm: string;
  edition: CharacterDefinition["edition"];
  limits: BeastLimits;
  busy: boolean;
  error: string | undefined;
  only?: (beast: BeastShape) => boolean;
  empty?: string;
  before?: ReactNode;
  blocked?: string | null;
  onChoose: (beast: BeastShape) => void;
  onClose: () => void;
}) {
  const beasts = useBeastShapes(edition, limits);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const items = (beasts.data?.items ?? []).filter((each) => only?.(each) ?? true);
  const beast = items.find((each) => shapeKey(each) === picked);
  const ready = beast !== undefined && !busy && !blocked;
  const needle = query.trim().toLowerCase();
  const noMatch = needle !== "" && !items.some((each) => each.name.toLowerCase().includes(needle));

  return (
    <Modal onClose={() => !busy && onClose()} size="narrow">
      <ModalEntry
        title={title}
        meta={limitWords(limits)}
        footer={
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-disabled={busy}
              onClick={() => !busy && onClose()}
              className={SECONDARY}
            >
              Cancel
            </button>
            <button
              type="button"
              aria-disabled={!ready}
              title={blocked ?? undefined}
              onClick={() => ready && onChoose(beast)}
              className={PRIMARY}
            >
              {confirm}
            </button>
          </div>
        }
      >
        {before}
        {beasts.isPending ? (
          <p className="text-muted text-row">Loading beasts…</p>
        ) : beasts.isError ? (
          <p role="alert" className="text-error text-row">
            The beasts could not be loaded: {beasts.error.message}
          </p>
        ) : items.length === 0 ? (
          <p className="text-muted text-row">{empty}</p>
        ) : (
          <FormField
            label="Beast"
            status={noMatch ? `No beast matches “${query.trim()}”.` : undefined}
          >
            {(control) => (
              <Combobox
                {...control}
                placeholder="Search beasts…"
                options={items.map((each) => ({
                  key: shapeKey(each),
                  label: each.name,
                  detail: `CR ${each.cr} · ${each.source}`,
                }))}
                value={query}
                selected={picked}
                onChange={(next, option) => {
                  setQuery(next);
                  setPicked(option?.key ?? null);
                }}
              />
            )}
          </FormField>
        )}
        {error && (
          <p role="alert" className="text-error text-row">
            {error}
          </p>
        )}
      </ModalEntry>
    </Modal>
  );
}
