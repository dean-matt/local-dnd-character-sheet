import { type CharacterState, polymorphEndedState } from "@dnd/character";

/** How each form ends: the state without it, and the words announcing it for a form `name`d. */
export const FORM_ENDED = {
  polymorph: {
    state: polymorphEndedState,
    text: (name: string) => `Polymorph into ${name} ended`,
  },
  wildShape: {
    state: (state: CharacterState): CharacterState => ({ ...state, wildShape: null }),
    text: (name: string) => `Reverted from ${name}.`,
  },
};
