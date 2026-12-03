import { type CharacterDefinition, type EditionChange, editionPickKey } from "@dnd/character";
import { EDITION_LABELS } from "../../../lib/editionLabels.ts";
import { editionDifferences } from "./editionDifferences.ts";
import { PICK_LABEL } from "./pickLabels.ts";

export interface EditionChangeSummaryProps {
  before: CharacterDefinition;
  after: CharacterDefinition;
  change: EditionChange;
  /** The class features whose choices the player makes again on the sheet. */
  rechoose: readonly string[];
  /** The picks the player replaced or removed, by `editionPickKey`, which their own list names. */
  chosen: ReadonlySet<string>;
}

/**
 * What the edition change does once saved: the picks that move to the other edition's row
 * of the same name, folded away since there are many, what the character loses and gains by
 * name, the class features to choose again on the sheet, and how many homebrew picks stay as
 * they are.
 */
export function EditionChangeSummary({
  before,
  after,
  change,
  rechoose,
  chosen,
}: EditionChangeSummaryProps) {
  const from = EDITION_LABELS[before.edition];
  const to = EDITION_LABELS[after.edition];
  const moved = change.moved.filter(({ pick }) => !chosen.has(editionPickKey(pick)));
  const kept = change.kept.length;
  return (
    <section>
      <h3 className="mb-1 font-semibold text-row">What changes</h3>
      <ul className="flex flex-col gap-1 text-row">
        {moved.length > 0 && (
          <li>
            <details>
              <summary>
                {moved.length === 1
                  ? `1 pick moves from its ${from} row to its ${to} row`
                  : `${moved.length} picks move from their ${from} rows to their ${to} rows`}
              </summary>
              <ul className="mt-1 ml-4 list-disc">
                {moved.map(({ pick, to: row }) => (
                  <li key={editionPickKey(pick)}>
                    {PICK_LABEL[pick.type]}: {pick.ref.name} ({pick.ref.source} to{" "}
                    {"source" in row ? row.source : "homebrew"})
                  </li>
                ))}
              </ul>
            </details>
          </li>
        )}
        {editionDifferences(before, after).map(({ label, removed, added }) => (
          <li key={label}>
            <span className="font-semibold">{label}:</span>
            {removed.length > 0 && ` loses ${removed.join(", ")}`}
            {removed.length > 0 && added.length > 0 && ";"}
            {added.length > 0 && ` gains ${added.join(", ")}`}
          </li>
        ))}
        {rechoose.length > 0 && (
          <li>
            <span className="font-semibold">Choose again on the sheet:</span> {rechoose.join(", ")}
          </li>
        )}
        {kept > 0 && (
          <li>
            {kept === 1
              ? "1 homebrew pick stays as it is."
              : `${kept} homebrew picks stay as they are.`}
          </li>
        )}
      </ul>
    </section>
  );
}
