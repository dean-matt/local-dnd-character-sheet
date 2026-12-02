import { PawPrint } from "lucide-react";
import { ProficiencyRing } from "./ProficiencyRing.tsx";
import { PROFICIENCY_MARK, type ProficiencyLevel } from "./proficiencyMark.ts";

/**
 * Spells out the marks a title tooltip alone would hide from a keyboard or touch reader,
 * the paw among them while a `form` supplies numbers.
 */
export function ProficiencyLegend({ form }: { form?: string | undefined }) {
  return (
    <p aria-hidden="true" className="flex flex-wrap items-center gap-x-3 text-muted text-row">
      {(Object.keys(PROFICIENCY_MARK) as ProficiencyLevel[]).map((level) => (
        <span key={level} className="flex items-center gap-1">
          <ProficiencyRing level={level} />
          {PROFICIENCY_MARK[level].text}
        </span>
      ))}
      <span>* Overridden</span>
      {form && (
        <span className="flex items-center gap-1">
          <PawPrint size={12} className="text-accent-text" />
          From {form}
        </span>
      )}
    </p>
  );
}
