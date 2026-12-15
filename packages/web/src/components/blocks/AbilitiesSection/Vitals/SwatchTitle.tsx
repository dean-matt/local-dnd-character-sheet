/** A column title behind a swatch of the ring segment its column sets. */
export function SwatchTitle({ label, swatch }: { label: string; swatch: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span aria-hidden="true" className="size-2 rounded-xs" style={{ background: swatch }} />
      {label}
    </span>
  );
}
