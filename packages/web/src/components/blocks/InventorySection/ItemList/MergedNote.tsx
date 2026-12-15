import { LockedNote } from "./LockedNote.tsx";

/** The line on a row whose item merged into the form `form`, ending in what it `lost`. */
export function MergedNote({ form, lost = "" }: { form: string; lost?: string }) {
  return (
    <LockedNote>
      Merged into {form}
      {lost}
    </LockedNote>
  );
}
