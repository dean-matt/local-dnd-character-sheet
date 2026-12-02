import type { CharacterState, ContentRef } from "@dnd/character";
import { polymorphEndedState } from "@dnd/character";

export type Held = {
  kind: "polymorph" | "wildShape";
  form: ContentRef;
  title: string;
  ended: string;
  end: (state: CharacterState) => CharacterState;
};

/** The forms the character holds, a Polymorph before the Wild Shape it landed on. */
export function heldForms(state: CharacterState): Held[] {
  const held: (Held | null)[] = [
    state.polymorph && {
      kind: "polymorph",
      form: state.polymorph,
      title: `Polymorphed into ${state.polymorph.name}`,
      ended: `Polymorph into ${state.polymorph.name} ended`,
      end: polymorphEndedState,
    },
    state.wildShape && {
      kind: "wildShape",
      form: state.wildShape,
      title: `Wild Shape: ${state.wildShape.name}`,
      ended: `Reverted from ${state.wildShape.name}.`,
      end: (latest: CharacterState) => ({ ...latest, wildShape: null }),
    },
  ];
  return held.filter((each) => each !== null);
}
