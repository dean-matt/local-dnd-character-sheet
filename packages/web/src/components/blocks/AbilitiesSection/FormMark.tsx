import { PawPrint } from "lucide-react";

/**
 * Marks a number a form supplies in place of the character's own, in words for a screen reader
 * unless `silent`, for a caller that speaks them after the number the mark sits before.
 */
export function FormMark({ form, silent = false }: { form: string; silent?: boolean }) {
  return (
    <span title={`From ${form}`} className="flex shrink-0 items-center text-accent-text">
      <PawPrint size={12} aria-hidden="true" />
      {!silent && <span className="sr-only">, from {form}</span>}
    </span>
  );
}
