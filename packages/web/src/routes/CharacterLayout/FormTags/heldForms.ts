import type { CharacterState, ContentRef } from "@dnd/character";

export type Held = { kind: "polymorph" | "wildShape"; form: ContentRef; title: string };

/** The forms the character holds, a Polymorph before the Wild Shape it landed on. */
export function heldForms(state: CharacterState): Held[] {
  const held: (Held | null)[] = [
    state.polymorph && {
      kind: "polymorph",
      form: state.polymorph,
      title: `Polymorphed into ${state.polymorph.name}`,
    },
    state.wildShape && {
      kind: "wildShape",
      form: state.wildShape,
      title: `Wild Shape: ${state.wildShape.name}`,
    },
  ];
  return held.filter((each) => each !== null);
}
