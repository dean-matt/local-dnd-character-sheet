import { Info } from "lucide-react";
import { TOGGLE_PILL } from "../../../../../lib/chipStyles.ts";
import { Tooltip } from "../../../../Tooltip.tsx";

/**
 * The Prepared pill of a spell the character cannot unprepare, beside an info icon that
 * says why. `source` names the feat, race or other row it was picked for; without one the
 * spell was granted. The icon is the only tab stop, and its tooltip is the icon's description.
 */
export function AlwaysPrepared({ name, source }: { name: string; source: string | undefined }) {
  return (
    <>
      <Tooltip
        className="inline-flex"
        tip={`Always prepared: ${source ?? "this spell is granted"}. It does not count against the prepared limit.`}
      >
        {(describedBy) => (
          <button
            type="button"
            aria-label={`Why ${name} is always prepared`}
            aria-describedby={describedBy}
            className="flex text-muted"
          >
            <Info size={14} aria-hidden />
          </button>
        )}
      </Tooltip>
      <span className={`${TOGGLE_PILL} border-accent bg-accent text-white`}>Prepared</span>
    </>
  );
}
