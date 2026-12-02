import { Lock } from "lucide-react";

/** The line on a row whose item merged into the form `form`. */
export function MergedNote({ form }: { form: string }) {
  return (
    <span className="inline-flex items-center gap-1 text-label text-secondary">
      <Lock aria-hidden="true" size={11} />
      Merged into {form}
    </span>
  );
}
