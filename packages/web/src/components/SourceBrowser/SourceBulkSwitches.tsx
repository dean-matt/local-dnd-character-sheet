const bulkBtn =
  "rounded-control border border-border px-2 py-1 text-label text-muted hover:bg-subtle";

/** Turns every source in `sources` on or off at once through `onTurn`. */
export function SourceBulkSwitches({
  sources,
  describedBy,
  onTurn,
}: {
  sources: readonly string[];
  /** The ids of the text naming which sources these cover, since both buttons read alike. */
  describedBy: string;
  onTurn: (sources: readonly string[], on: boolean) => void;
}) {
  return (
    <div className="flex shrink-0 gap-2">
      <button
        type="button"
        aria-describedby={describedBy}
        onClick={() => onTurn(sources, true)}
        className={bulkBtn}
      >
        Turn all on
      </button>
      <button
        type="button"
        aria-describedby={describedBy}
        onClick={() => onTurn(sources, false)}
        className={bulkBtn}
      >
        Turn all off
      </button>
    </div>
  );
}
