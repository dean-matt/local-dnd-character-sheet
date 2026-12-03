import { Lock } from "lucide-react";

/** The line on a row whose item merged into the form `form`, ending in what it `lost`. */
export function MergedNote({ form, lost = "" }: { form: string; lost?: string }) {
  return (
    <span className="inline-flex items-center gap-1 text-label text-secondary">
      <Lock aria-hidden="true" size={11} />
      Merged into {form}
      {lost}
    </span>
  );
}
