import type { BeastShape } from "@dnd/catalog";
import {
  type CharacterDerived,
  type CharacterRecord,
  type CharacterState,
  refKey,
} from "@dnd/character";
import { useRef, useState } from "react";
import { useHeldSave } from "../../../../hooks/useHeldSave.ts";
import { PILL } from "../../../../lib/chipStyles.ts";
import { BeastDialog } from "../../../BeastDialog.tsx";

const shapeKey = (beast: BeastShape) => refKey({ name: beast.name, source: beast.source });

const BUTTON =
  "h-6 rounded-control border border-border bg-surface px-2 font-semibold text-label hover:bg-subtle aria-disabled:cursor-not-allowed aria-disabled:opacity-50";

/**
 * A Wild Shape's Use, which opens the beasts its limits allow, or for a 2024 druid the forms
 * they know, with Forms beside it to learn and forget them; `onChoose` spends the use
 * with the pick and resolves whether it landed, which closes the dialog. The beast the
 * character is, where they are one, shows beside it with Revert, whose `onRevert` clears it.
 * The caller owns `open` so it can hide its own error while the dialog shows it.
 */
export function WildShapeUse({
  character,
  limits,
  form,
  blocked,
  busy,
  error,
  open,
  onOpenChange,
  onChoose,
  onRevert,
}: {
  character: CharacterRecord;
  limits: NonNullable<CharacterDerived["wildShape"]>;
  form: CharacterState["wildShape"];
  blocked: string | null;
  busy: boolean;
  error: string | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChoose: (beast: BeastShape) => Promise<boolean>;
  onRevert: () => void;
}) {
  const opener = useRef<HTMLButtonElement>(null);
  const [learning, setLearning] = useState(false);
  const save = useHeldSave(character.id, "Wild Shape forms");
  const disabled = busy || blocked !== null;
  const limit = limits.known;
  const known = character.definition.knownForms;
  const isKnown = (beast: BeastShape) => known.some((ref) => refKey(ref) === shapeKey(beast));

  function close() {
    onOpenChange(false);
    opener.current?.focus();
  }

  async function choose(beast: BeastShape) {
    if (await onChoose(beast)) close();
  }

  return (
    <>
      <button
        ref={opener}
        type="button"
        aria-label="Use Wild Shape"
        title={blocked ?? "Use"}
        aria-disabled={disabled}
        onClick={() => !disabled && onOpenChange(true)}
        className={BUTTON}
      >
        Use
      </button>
      {limit !== undefined && (
        <button
          type="button"
          aria-label="Wild Shape forms"
          title="Learn and forget forms"
          onClick={() => setLearning(true)}
          className={BUTTON}
        >
          Forms
        </button>
      )}
      {form && (
        <>
          <span className="text-row">As {form.name}</span>
          <button
            type="button"
            aria-label={`Revert from ${form.name}`}
            title="Revert"
            aria-disabled={busy}
            onClick={onRevert}
            className={BUTTON}
          >
            Revert
          </button>
        </>
      )}
      {open && (
        <BeastDialog
          title="Wild Shape"
          confirm="Transform"
          edition={character.definition.edition}
          limits={limits}
          busy={busy}
          error={error && `Wild Shape was not used: ${error}`}
          only={limit === undefined ? undefined : isKnown}
          empty="No known form fits. Learn forms with Forms."
          onChoose={choose}
          onClose={close}
        />
      )}
      {learning && limit !== undefined && (
        <BeastDialog
          key={known.length}
          title="Wild Shape forms"
          confirm="Learn"
          edition={character.definition.edition}
          limits={limits}
          busy={false}
          error={undefined}
          only={(beast) => !isKnown(beast)}
          empty="No other beast fits these limits."
          blocked={
            known.length >= limit
              ? `${known.length} of ${limit} forms known: forget one to learn another`
              : null
          }
          before={
            <div className="flex flex-col gap-1.5">
              <p
                role="status"
                className={known.length > limit ? "text-error text-row" : "text-row"}
              >
                {known.length} of {limit} forms known
                {known.length > limit ? `: forget ${known.length - limit} to match your level` : ""}
              </p>
              <ul className="flex flex-wrap gap-1.5">
                {known.map((ref) => (
                  <li key={refKey(ref)} className={`${PILL} flex items-center gap-1.5`}>
                    {ref.name}
                    <button
                      type="button"
                      aria-label={`Forget ${ref.name}`}
                      onClick={() =>
                        save(refKey(ref), (latest) => ({
                          ...latest,
                          knownForms: latest.knownForms.filter(
                            (each) => refKey(each) !== refKey(ref),
                          ),
                        }))
                      }
                      className="text-muted hover:text-ink"
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          }
          onChoose={(beast) =>
            save(shapeKey(beast), (latest) => ({
              ...latest,
              knownForms: [...latest.knownForms, { name: beast.name, source: beast.source }],
            }))
          }
          onClose={() => setLearning(false)}
        />
      )}
    </>
  );
}
