import { type ReactNode, useState } from "react";
import { useMatch } from "react-router";
import { EmptyState } from "../EmptyState.tsx";
import { ErrorState } from "../ErrorState.tsx";
import type { AddOutcome } from "../hooks/useAddToCharacter.ts";
import { useCatalogRow } from "../hooks/useCatalogRow.ts";
import type { HomebrewCollection } from "../hooks/useHomebrew.ts";
import { LoadingState } from "../LoadingState.tsx";
import { addableAt } from "../lib/addable.ts";
import { ApiError } from "../lib/api.ts";
import { matchCatalogTarget } from "../lib/catalogRows.ts";
import { shownName } from "../lib/shownName.ts";
import { AddedNotice } from "./AddedNotice.tsx";
import { AddTo } from "./AddTo/AddTo.tsx";
import { EditHomebrewButton } from "./EditHomebrewButton.tsx";
import { JsonView } from "./JsonView.tsx";
import { ModalEntry } from "./ModalEntry.tsx";
import { RulesEntries } from "./RulesEntries/RulesEntries.tsx";
import { ResolvedRefs } from "./resolvedRefsContext.ts";
import { RollingCreature, RollingSpell } from "./rollerContext.ts";
import { SourceChip } from "./SourceChip.tsx";
import { TypeChip } from "./TypeChip.tsx";

const capitalized = (label: string) => label.charAt(0).toUpperCase() + label.slice(1);

/**
 * The homebrew row's collection and id, where it is one a detail edits: an item or a spell
 * opened on a sheet.
 */
const editableOf = (
  onSheet: boolean,
  homebrew?: { collection: HomebrewCollection; record: { id: string } },
) =>
  onSheet && (homebrew?.collection === "items" || homebrew?.collection === "spells")
    ? { collection: homebrew.collection, id: homebrew.record.id }
    : undefined;

/**
 * One catalog or homebrew row as an entry of a `Modal`, fetched while it shows. An item, a
 * spell or a feat ends on "Add to…"; a homebrew item or spell opened on a sheet offers Edit
 * before it.
 */
export function CatalogEntry({ address }: { address: string }) {
  const match = matchCatalogTarget(address);
  const row = useCatalogRow(match);
  const [added, setAdded] = useState<AddOutcome>();
  const onSheet = useMatch("/characters/:id/p/:slug") !== null;
  const entry = (
    title: string,
    body: ReactNode,
    badge?: ReactNode,
    meta?: ReactNode,
    footer?: ReactNode,
  ) => (
    <ModalEntry title={title} badge={badge} meta={meta} footer={footer}>
      {body}
    </ModalEntry>
  );

  if (!match || (row.error instanceof ApiError && row.error.status === 404)) {
    const lookedFor = match ? match.target.lookedFor(match.key) : address;
    return entry("Not found", <p className="text-muted">Nothing answers to {lookedFor}.</p>);
  }
  if (row.isError) return entry("Could not load", <ErrorState error={row.error} />);
  if (row.isPending) return entry("Loading…", <LoadingState />);

  const { source, edition, entries, json, kind } = row.data;
  const name = shownName(row.data.name);
  const label = match.target.label(match.key);
  // An item group can share its shown name and source with one of the items it groups,
  // as Potion of Healing (DMG) does, and a character owns the items rather than the group.
  const group = kind === "itemGroup";
  const qualifier = group ? "Item group" : row.data.qualifier;
  const addable = group ? undefined : addableAt(address, row.data.name, source);
  const editable = editableOf(onSheet, row.data.homebrew);
  return entry(
    name,
    <>
      {addable && <AddedNotice outcome={added} />}
      {entries.length > 0 ? (
        // A block of its own: the map of the sheet that opened it holds none of this row's references.
        // Nor is this row the spell or creature whose text opened it, so its rolls are not theirs.
        <ResolvedRefs value={null}>
          <RollingSpell value={null}>
            <RollingCreature value={null}>
              <RulesEntries entries={entries} headingLevel={3} />
            </RollingCreature>
          </RollingSpell>
        </ResolvedRefs>
      ) : (
        <EmptyState>This row carries no rules text of its own.</EmptyState>
      )}
      <JsonView json={json} />
    </>,
    <TypeChip type={label}>{capitalized(label)}</TypeChip>,
    <span className="flex items-center gap-2">
      {qualifier}
      <SourceChip source={source} edition={edition} of={label} />
    </span>,
    (editable || addable) && (
      <div className="flex gap-2">
        {editable && <EditHomebrewButton {...editable} />}
        {addable && <AddTo row={addable} onAdded={setAdded} look="primary" above />}
      </div>
    ),
  );
}
