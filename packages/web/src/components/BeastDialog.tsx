import type { BeastShape } from "@dnd/catalog";
import type { CharacterDefinition } from "@dnd/character";
import { useId, useState } from "react";
import { type BeastLimits, useBeastShapes } from "../hooks/useBeastShapes.ts";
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
 * The catalog beasts within `limits`, one picked at a time, as a Wild Shape use or a beast
 * companion offers them. `confirm` names the button that takes the pick; the caller saves it and
 * closes the dialog once it lands, and `error` says why it did not.
 */
export function BeastDialog({
  title,
  confirm,
  edition,
  limits,
  busy,
  error,
  onChoose,
  onClose,
}: {
  title: string;
  confirm: string;
  edition: CharacterDefinition["edition"];
  limits: BeastLimits;
  busy: boolean;
  error: string | undefined;
  onChoose: (beast: BeastShape) => void;
  onClose: () => void;
}) {
  const id = useId();
  const beasts = useBeastShapes(edition, limits);
  const [picked, setPicked] = useState<string>();
  const beast = beasts.data?.items.find((each) => shapeKey(each) === picked);
  const ready = beast !== undefined && !busy;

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
              onClick={() => ready && onChoose(beast)}
              className={PRIMARY}
            >
              {confirm}
            </button>
          </div>
        }
      >
        {beasts.isPending ? (
          <p className="text-muted text-row">Loading beasts…</p>
        ) : beasts.isError ? (
          <p role="alert" className="text-error text-row">
            The beasts could not be loaded: {beasts.error.message}
          </p>
        ) : beasts.data.items.length === 0 ? (
          <p className="text-muted text-row">No beast in the catalog fits these limits.</p>
        ) : (
          <fieldset className="flex max-h-80 flex-col gap-1 overflow-y-auto">
            <legend className="mb-1 font-semibold text-label text-muted uppercase tracking-label">
              Beast
            </legend>
            {beasts.data.items.map((each) => (
              <label key={shapeKey(each)} className="flex items-center gap-2 text-row">
                <input
                  type="radio"
                  name={`${id}-beast`}
                  checked={picked === shapeKey(each)}
                  onChange={() => setPicked(shapeKey(each))}
                />
                <span>
                  {each.name} <span className="text-muted">CR {each.cr}</span>{" "}
                  <span className="text-muted text-label">{each.source}</span>
                </span>
              </label>
            ))}
          </fieldset>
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
