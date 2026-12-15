/** A column of a popover laid out in columns, one rule between them. */
export const COLUMN = "flex flex-col gap-2 bg-surface px-3 py-2.5";

export const COLUMNS = "grid grid-cols-[repeat(auto-fit,minmax(10rem,1fr))] gap-px bg-border";

export const HEADER = "flex min-h-8 items-center justify-between gap-4";

export const TITLE = "font-semibold text-label text-muted uppercase tracking-label";

/** A breakdown popover's width for its count of columns, no wider than the window. */
export const BREAKDOWN_WIDTH = [
  "",
  "w-[min(18rem,calc(100vw-2rem))]",
  "w-[min(26rem,calc(100vw-2rem))]",
  "w-[min(36rem,calc(100vw-2rem))]",
  "w-[min(46rem,calc(100vw-2rem))]",
  "w-[min(56rem,calc(100vw-2rem))]",
] as const;

/** The strip across a breakdown's bottom that holds its override fields. */
export const OVERRIDE_FOOTER = "flex flex-col gap-1.5 border-border border-t bg-subtle px-3 py-2";
