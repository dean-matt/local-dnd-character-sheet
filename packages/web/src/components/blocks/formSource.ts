import type { Derived } from "@dnd/character";

/** A value a form supplies: the form's name and the character's own value it stands in for. */
export type FormSource = { form: string; own: Derived<number> };
