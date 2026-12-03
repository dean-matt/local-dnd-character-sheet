import {
  type CharacterRecord,
  type EditionChoice,
  type EditionPick,
  editionPickKey,
} from "@dnd/character";
import { useId, useState } from "react";
import { Modal } from "../../../components/Modal.tsx";
import { ModalEntry } from "../../../components/ModalEntry.tsx";
import { SourceIncreases } from "../../../components/SourceIncreases.tsx";
import { useUpdateCharacterDefinition } from "../../../hooks/useUpdateCharacterDefinition.ts";
import { EDITION_LABELS } from "../../../lib/editionLabels.ts";
import { BackgroundFeatChoice } from "./BackgroundFeatChoice.tsx";
import { ChosenPicks } from "./ChosenPicks.tsx";
import { EditionChangeSummary } from "./EditionChangeSummary.tsx";
import { withoutDependents } from "./editionChoices.ts";
import { RequiredSubrace } from "./RequiredSubrace.tsx";
import { UnresolvedPick } from "./UnresolvedPick.tsx";
import { type EditionDecisions, useEditionChange } from "./useEditionChange.ts";

const BUTTON = "rounded-control px-3.5 py-2 font-semibold text-row";

/**
 * Moves the character to the other edition's rules. It shows what the change does before
 * anything is saved: the picks that move to the other edition's row of the same name, those
 * it prints none of, which the player replaces or removes, and what the old rows granted that
 * leaves and the new rows grant that arrives. The change saves as one undo entry, and only
 * once nothing waits on the player.
 */
export function EditionChangeDialog({
  character,
  onClose,
}: {
  character: CharacterRecord;
  onClose: () => void;
}) {
  const { definition } = character;
  const [decisions, setDecisions] = useState<EditionDecisions>({
    choices: new Map(),
    placed: {},
  });
  const plan = useEditionChange(definition, decisions);
  const write = useUpdateCharacterDefinition(character.id);
  const formId = useId();
  const to = EDITION_LABELS[plan.edition];

  const choose = (pick: EditionPick, choice: EditionChoice | undefined) =>
    setDecisions((current) => {
      const choices = withoutDependents(current.choices, pick);
      const key = editionPickKey(pick);
      if (choice === undefined) choices.delete(key);
      else choices.set(key, choice);
      return { ...current, choices };
    });
  const unresolved = plan.change?.unresolved ?? [];
  const { outstanding } = plan;
  const ready = plan.planned !== undefined && outstanding === 0 && !write.isPending;
  const loadingText = plan.failed ? undefined : `Finding the ${to} rows…`;

  return (
    <Modal onClose={onClose}>
      <ModalEntry
        title={`Change ${character.name} to the ${to} rules?`}
        footer={
          <div className="flex flex-wrap items-center gap-2">
            <p role="alert" className="text-error text-row">
              {write.isError && `The change did not save: ${write.error.message}`}
              {plan.failed && "The rules the change reads did not load."}
            </p>
            {plan.planned && outstanding > 0 && (
              <p className="text-muted text-row">
                {outstanding === 1
                  ? "One choice is left to make."
                  : `${outstanding} choices are left to make.`}
              </p>
            )}
            <button
              type="button"
              onClick={onClose}
              className={`${BUTTON} border border-border bg-surface text-ink hover:bg-subtle`}
            >
              Cancel
            </button>
            <button
              type="submit"
              form={formId}
              aria-disabled={!ready}
              className={`${BUTTON} bg-accent text-white hover:bg-accent-hover aria-disabled:cursor-not-allowed aria-disabled:opacity-50`}
            >
              Change to {to}
            </button>
          </div>
        }
      >
        <form
          id={formId}
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!ready || !plan.planned) return;
            const planned = plan.planned;
            write.mutate(
              { edit: () => planned, readAt: character.updatedAt, ownUndoEntry: true },
              { onSuccess: onClose },
            );
          }}
        >
          <p>
            Each pick moves to the {to} row of the same name. Hit points rolled at each level,
            ability scores, money, notes, appearance and backstory stay as they are. Undo reverses
            the whole change.
          </p>
          {!plan.planned && loadingText && <p className="text-muted text-row">{loadingText}</p>}

          {outstanding > 0 && (
            <section>
              <h3 className="mb-1 font-semibold text-row">Needs a choice</h3>
              <ul className="flex flex-col gap-1.5">
                {unresolved.map((pick) => (
                  <UnresolvedPick
                    key={editionPickKey(pick)}
                    pick={pick}
                    edition={plan.edition}
                    subraces={plan.subraces}
                    onChoose={(choice) => choose(pick, choice)}
                  />
                ))}
              </ul>
            </section>
          )}
          {(plan.subraceNeeded || decisions.subrace) && (
            <RequiredSubrace
              edition={to}
              subraces={plan.subraces}
              value={decisions.subrace}
              onChange={(subrace) => setDecisions((current) => ({ ...current, subrace }))}
            />
          )}
          {plan.offers && (plan.featNeeded || plan.backgroundFeat) && (
            <BackgroundFeatChoice
              options={plan.offers.options}
              value={plan.backgroundFeat}
              onChange={(backgroundFeat) =>
                setDecisions(({ backgroundFeat: _, ...current }) => ({
                  ...current,
                  ...(backgroundFeat && { backgroundFeat }),
                }))
              }
            />
          )}
          {plan.sources
            .filter((source) => source.alternatives.length > 1)
            .map((source) => (
              <SourceIncreases
                key={source.grantedBy}
                source={source}
                mine={plan.increasesOf(source)}
                onChange={(next) =>
                  setDecisions((current) => ({
                    ...current,
                    placed: { ...current.placed, [source.grantedBy]: next },
                  }))
                }
              />
            ))}

          <ChosenPicks
            picks={plan.picks}
            choices={decisions.choices}
            onUndo={(pick) => choose(pick, undefined)}
          />
          {plan.planned && plan.change && (
            <EditionChangeSummary
              before={definition}
              after={plan.planned}
              change={plan.change}
              rechoose={plan.rechoose}
              chosen={new Set(decisions.choices.keys())}
            />
          )}
        </form>
      </ModalEntry>
    </Modal>
  );
}
