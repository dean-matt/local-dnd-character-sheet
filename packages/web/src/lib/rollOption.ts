import type { RollEffectEntry, RollFailure, RollOption } from "@dnd/character";

/** A roll's conditional entry: an effect, an option or an automatic failure. */
export type Offered = RollEffectEntry | RollOption | RollFailure;

/** What a conditional entry does to the roll, as its checkbox reads. */
export const doing = (entry: Offered) =>
  "fails" in entry
    ? "Fail"
    : "mode" in entry
      ? entry.mode === "advantage"
        ? "Adv"
        : "Dis"
      : `+${entry.dice ?? entry.value}`;

export const optionKey = (entry: Offered) => `${entry.source}|${doing(entry)}|${entry.condition}`;

/** `terms` with the ticked options' flat terms after them; the same array where there are none. */
export const withTerms = <T>(terms: T[] | undefined, flat: readonly T[]) =>
  flat.length === 0 ? terms : terms && [...terms, ...flat];
