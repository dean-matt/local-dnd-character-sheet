import { PawPrint } from "lucide-react";
import { useRef, useState } from "react";
import { Modal } from "../../../components/Modal.tsx";
import { ModalEntry } from "../../../components/ModalEntry.tsx";
import { FormStatBlock } from "./FormStatBlock.tsx";
import type { Held } from "./heldForms.ts";

const BUTTON =
  "h-8 rounded-control border border-border bg-surface px-3 font-semibold text-row hover:bg-subtle aria-disabled:cursor-not-allowed aria-disabled:opacity-50";

/** The header tag naming one `held` form, which opens its stat block with End form beneath. */
export function FormTag({
  characterId,
  held,
  busy,
  error,
  onEnd,
}: {
  characterId: string;
  held: Held;
  busy: boolean;
  error: string | undefined;
  /** Ends the form in one write, resolving whether it landed. */
  onEnd: () => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);

  function close() {
    setOpen(false);
    setTimeout(() => opener.current?.focus(), 0);
  }

  async function end() {
    if (await onEnd()) setOpen(false);
  }

  return (
    <>
      <button
        ref={opener}
        type="button"
        title={`${held.title}: open the stat block`}
        onClick={() => setOpen(true)}
        className="flex h-8 max-w-48 shrink items-center gap-1.5 rounded-pill border border-accent bg-accent-tint px-2.5 font-semibold text-accent-text text-row hover:bg-subtle"
      >
        <PawPrint size={14} aria-hidden="true" className="shrink-0" />
        <span className="truncate">{held.title}</span>
      </button>
      {open && (
        <Modal onClose={close}>
          <ModalEntry
            title={held.title}
            footer={
              <button type="button" aria-disabled={busy} onClick={end} className={BUTTON}>
                End form
              </button>
            }
          >
            <FormStatBlock characterId={characterId} held={held} />
            {error && (
              <p role="alert" className="text-error text-row">
                The form did not end: {error}
              </p>
            )}
          </ModalEntry>
        </Modal>
      )}
    </>
  );
}
