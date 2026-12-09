import type { CatalogSource } from "@dnd/catalog";
import { useId, useState } from "react";
import { type SourceShelf, shelveSources } from "../../lib/sourceShelves.ts";
import { SourceSwitch } from "../SourceSwitch.tsx";
import { SourceBulkSwitches } from "./SourceBulkSwitches.tsx";
import { SourceGroupChips } from "./SourceGroupChips.tsx";

type SourceRow = { checked: boolean; locked?: boolean; note?: string };

const LAYOUT = {
  page: {
    gap: "gap-4",
    filter: "flex flex-wrap items-center gap-3",
    heading: "h2",
    shelves: "flex flex-col gap-4",
    list: "grid gap-2 sm:grid-cols-2 xl:grid-cols-3",
    row: "py-2.5",
  },
  card: {
    gap: "gap-3",
    filter: "flex flex-col gap-2",
    heading: "h4",
    shelves: "flex max-h-96 flex-col gap-3 overflow-y-auto",
    list: "flex flex-col gap-1.5",
    row: "py-2",
  },
} as const;

/**
 * One switch per source under a heading for each kind of book, with a filter, chips narrowing
 * the list to chosen groups, and switches for a whole group or everything the filter and
 * chips show. `row` says how each source's switch stands; `onToggle` and `onTurn` change it.
 */
export function SourceBrowser({
  sources,
  catalog,
  layout,
  row,
  onToggle,
  onTurn,
}: {
  sources: readonly string[];
  catalog: ReadonlyMap<string, CatalogSource> | undefined;
  /** `page` lays sources out in a grid under `h2` shelves; `card` in one scrolling column under `h4`, with the match count and its bulk switches below the filter rather than beside it. */
  layout: keyof typeof LAYOUT;
  row: (source: string) => SourceRow;
  onToggle: (source: string) => void;
  onTurn: (sources: readonly string[], on: boolean) => void;
}) {
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState<SourceShelf["label"][]>([]);
  const id = useId();
  const look = LAYOUT[layout];
  const Heading = look.heading;

  const groups = shelveSources(sources, catalog, "").map((shelf) => shelf.label);
  const shelves = shelveSources(sources, catalog, query).filter(
    (shelf) => chosen.length === 0 || chosen.includes(shelf.label),
  );
  const shown = shelves.flatMap((shelf) => shelf.sources.map(({ source }) => source));
  const filtering = query.trim() !== "";
  const narrowing = filtering || chosen.length > 0;
  const countOf = (n: number) => (n === 1 ? "1 source matches" : `${n} sources match`);
  const matchCount = countOf(shown.length);
  const noMatch =
    chosen.length > 0
      ? `No source in the chosen groups matches “${query.trim()}”.`
      : `No source matches “${query.trim()}”.`;

  return (
    <div className={`flex flex-col ${look.gap}`}>
      <div className={look.filter}>
        <label htmlFor={`${id}-filter`} className="sr-only">
          Filter sources
        </label>
        <input
          id={`${id}-filter`}
          type="search"
          placeholder="Filter by abbreviation or title…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="min-w-0 flex-1 rounded-control border border-border bg-surface px-3 py-2 text-body"
        />
        {narrowing && shown.length > 0 && (
          <div className="flex flex-wrap items-center gap-3">
            <p id={`${id}-shown`} aria-hidden="true" className="text-label text-muted">
              {matchCount}
            </p>
            <SourceBulkSwitches sources={shown} describedBy={`${id}-shown`} onTurn={onTurn} />
          </div>
        )}
      </div>
      <SourceGroupChips groups={groups} chosen={chosen} onChange={setChosen} />
      {/* Rendered even while empty: a live region added with its text is often not announced. */}
      <p role="status" aria-live="polite" className="sr-only">
        {narrowing ? (shown.length === 0 ? noMatch : matchCount) : ""}
      </p>
      {narrowing && shown.length === 0 && (
        <p aria-hidden="true" className="text-body text-muted italic">
          {noMatch}
        </p>
      )}
      {shelves.length > 0 && (
        <div className={look.shelves}>
          {shelves.map((shelf, index) => (
            <section
              key={shelf.label}
              aria-labelledby={`${id}-shelf-${index}`}
              className="flex flex-col gap-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Heading id={`${id}-shelf-${index}`} className="font-semibold text-row">
                  {shelf.label}
                </Heading>
                {filtering && (
                  <span id={`${id}-shelf-${index}-count`} hidden>
                    {countOf(shelf.sources.length)}
                  </span>
                )}
                <SourceBulkSwitches
                  sources={shelf.sources.map(({ source }) => source)}
                  describedBy={
                    filtering
                      ? `${id}-shelf-${index} ${id}-shelf-${index}-count`
                      : `${id}-shelf-${index}`
                  }
                  onTurn={onTurn}
                />
              </div>
              <ul className={look.list}>
                {shelf.sources.map(({ source, title }) => {
                  const { checked, locked, note } = row(source);
                  return (
                    <li
                      key={source}
                      className={`flex items-center justify-between gap-3 rounded-control bg-subtle px-3 ${look.row}`}
                    >
                      <div id={`${id}-${source}`} className="min-w-0">
                        <p className="font-semibold text-row">{source}</p>
                        {title && <p className="truncate text-label text-muted">{title}</p>}
                        {note && <p className="text-label text-muted">{note}</p>}
                      </div>
                      <SourceSwitch
                        labelledBy={`${id}-${source}`}
                        checked={checked}
                        locked={locked}
                        onToggle={() => onToggle(source)}
                      />
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
