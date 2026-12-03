import type { CharacterPageRecord } from "@dnd/character";
import { useCharacterDerived } from "./useCharacterDerived.ts";
import { useCharacterPages } from "./useCharacterPages.ts";
import { useCharacterState } from "./useCharacterState.ts";

/** The Companions preset as seeded, whatever its title: nothing on it but the companions section. */
const onlyCompanions = (page: CharacterPageRecord) =>
  page.slug === "companions" &&
  page.blocks.length > 0 &&
  page.blocks.every((block) => block.kind === "section" && block.section === "companions");

/**
 * The pages the sidebar lists and the sheet prints: every page not hidden, less the Companions
 * page while the character has no creature a feature grants and none summoned. Until the derived
 * block and the state load, the character counts as having none. A Companions page the user gave
 * another block stays listed, since it holds more than an empty list.
 */
export function useListedPages(id: string) {
  const pages = useCharacterPages(id);
  const derived = useCharacterDerived(id).data;
  const summons = useCharacterState(id).data?.state.summons ?? [];
  const accompanied =
    (derived?.companions.length ?? 0) + (derived?.beastCompanions.length ?? 0) + summons.length > 0;
  const listed = (pages.data ?? []).filter(
    (page) => !page.hidden && (accompanied || !onlyCompanions(page)),
  );
  return { query: pages, pages: listed };
}
