import type { CharacterRecord } from "@dnd/character";
import { Card } from "../../components/Card.tsx";
import { SourceBrowser } from "../../components/SourceBrowser/SourceBrowser.tsx";
import { useCatalogSources } from "../../hooks/useCatalogSources.ts";
import { useGlobalDisabledSources } from "../../hooks/useGlobalDisabledSources.ts";
import { useHeldSave } from "../../hooks/useHeldSave.ts";
import { useSearchSources } from "../../hooks/useSearchSources.ts";

/**
 * Which sources this character's pickers and searches offer, browsed as Settings browses
 * them. A switch narrows what Settings leaves on; a source Settings turned off reads off and
 * stays locked, and a bulk switch skips it, since a character never widens it. Each switch
 * saves on change, and the last one back on clears the list, so the character follows
 * Settings again.
 */
export function SourcesCard({ character }: { character: CharacterRecord }) {
  const write = useHeldSave(character.id, "Sources");
  const sources = useSearchSources();
  const titles = useCatalogSources();
  const global = useGlobalDisabledSources();
  const excluded = character.definition.excludedSources ?? [];

  const clear = () => write("sources", ({ excludedSources: _, ...latest }) => latest);
  const save = (change: (excluded: Set<string>) => void) =>
    write("sources", ({ excludedSources: current = [], ...latest }) => {
      const next = new Set(current);
      change(next);
      return { ...latest, ...(next.size > 0 && { excludedSources: [...next].sort() }) };
    });

  return (
    <Card
      title="Sources"
      aside={
        excluded.length > 0 && (
          <button
            type="button"
            onClick={clear}
            className="text-label text-muted underline hover:text-ink"
          >
            Follow Settings
          </button>
        )
      }
    >
      <p className="mb-2 text-muted text-row">
        {excluded.length > 0
          ? `${excluded.length} turned off for this character, on top of Settings.`
          : "Following the sources turned on in Settings."}
      </p>
      {sources.isPending && <p className="text-muted text-row">Loading sources…</p>}
      {sources.isError && (
        <p role="alert" className="text-error text-row">
          Sources did not load: {sources.error.message}
        </p>
      )}
      {sources.data && (
        <SourceBrowser
          sources={sources.data}
          catalog={titles.data}
          layout="card"
          row={(source) => {
            const off = global.includes(source);
            return {
              checked: !off && !excluded.includes(source),
              locked: off,
              ...(off && { note: "Off in Settings" }),
            };
          }}
          onToggle={(source) =>
            save((next) => {
              if (!next.delete(source)) next.add(source);
            })
          }
          onTurn={(list, on) =>
            save((next) => {
              for (const source of list) {
                if (global.includes(source)) continue;
                if (on) next.delete(source);
                else next.add(source);
              }
            })
          }
        />
      )}
    </Card>
  );
}
