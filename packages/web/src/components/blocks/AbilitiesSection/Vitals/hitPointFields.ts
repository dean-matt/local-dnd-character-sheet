/** Digits alone, so `Number` cannot read "1e1", "0x1E" or a sign; an empty field is none. */
export const parseCount = (raw: string) =>
  raw.trim() === "" ? 0 : /^\d+$/.test(raw.trim()) ? Number(raw.trim()) : Number.NaN;

export const count = (value: number) => (value === 0 ? "" : String(value));

export const WHOLE = { error: "The amount is a whole number." };
