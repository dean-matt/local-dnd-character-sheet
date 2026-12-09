import { useId } from "react";
import { SourceBrowser } from "../../components/SourceBrowser/SourceBrowser.tsx";
import { ErrorState } from "../../ErrorState.tsx";
import { useCatalogSources } from "../../hooks/useCatalogSources.ts";
import { useGlobalDisabledSources } from "../../hooks/useGlobalDisabledSources.ts";
import { useSearchSources } from "../../hooks/useSearchSources.ts";
import { LoadingState } from "../../LoadingState.tsx";
import { isCatalogOutOfDate } from "../../lib/api.ts";
import { getDisabledSources, setDisabledSources } from "../../lib/disabledSources.ts";

/**
 * One switch per source a search can return, turning its rows off in search and pickers,
 * under a group heading for each kind of book, with a filter, chips narrowing the list to
 * chosen groups, and switches for a whole group or everything the filter and chips show.
 */
export function SourcesSettings() {
  const { data, isPending, isError, error } = useSearchSources();
  const catalogSources = useCatalogSources();
  const catalog = catalogSources.data;
  const disabled = useGlobalDisabledSources();
  const id = useId();

  const toggle = (source: string) =>
    setDisabledSources(
      disabled.includes(source) ? disabled.filter((s) => s !== source) : [...disabled, source],
    );
  const turn = (sources: readonly string[], on: boolean) => {
    const next = new Set(getDisabledSources());
    for (const source of sources) {
      if (on) next.delete(source);
      else next.add(source);
    }
    setDisabledSources(next);
  };

  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-col gap-4">
      <div>
        <h1
          id={`${id}-title`}
          className="font-semibold text-label text-muted uppercase tracking-label"
        >
          Sources
        </h1>
        <p className="mt-1 text-label text-muted">
          Which sourcebooks show up in search and catalog pickers. Turning one off hides its rows
          there and leaves the synced catalog as it is.
        </p>
      </div>
      {(isPending || catalogSources.isPending) && <LoadingState label="Loading sources…" />}
      {isError && <ErrorState error={error} />}
      {data && !catalogSources.isPending && (
        <>
          {catalogSources.isError && !isCatalogOutOfDate(catalogSources.error) && (
            <p className="text-label text-error">
              Titles and groups did not load, so every source sits under Other.
            </p>
          )}
          <SourceBrowser
            sources={data}
            catalog={catalog}
            layout="page"
            row={(source) => ({ checked: !disabled.includes(source) })}
            onToggle={toggle}
            onTurn={turn}
          />
        </>
      )}
    </section>
  );
}
