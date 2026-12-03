import type { EditionPickType } from "@dnd/character";

/** What each kind of pick is called where the edition change names one. */
export const PICK_LABEL: Record<EditionPickType, string> = {
  class: "Class",
  subclass: "Subclass",
  race: "Race",
  subrace: "Subrace",
  background: "Background",
  feat: "Feat",
  optionalFeature: "Option",
  spell: "Spell",
  item: "Item",
  skill: "Skill",
  language: "Language",
};
