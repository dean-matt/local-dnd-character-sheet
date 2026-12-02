import type { Derived, FormComparison } from "@dnd/character";

/**
 * A form's part in a value: the character's `own` value where the form supplies this one, and
 * the two bonuses Wild Shape compared where the druid and the beast share a proficiency.
 */
export type FormSource = { form: string; own?: Derived<number>; compared?: FormComparison };
