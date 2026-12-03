import { AbilitiesSection } from "./AbilitiesSection/AbilitiesSection.tsx";
import { BackstorySection } from "./BackstorySection.tsx";
import { CombatSection } from "./CombatSection/CombatSection.tsx";
import { CompanionsSection } from "./CompanionsSection/CompanionsSection.tsx";
import { FeaturesSection } from "./FeaturesSection/FeaturesSection.tsx";
import { IdentitySection } from "./IdentitySection/IdentitySection.tsx";
import { InventorySection } from "./InventorySection/InventorySection.tsx";
import { LevelSection } from "./LevelSection/LevelSection.tsx";
import { NotesSection } from "./NotesSection.tsx";
import { SpellsSection } from "./SpellsSection/SpellsSection.tsx";
import type { BlockViewProps } from "./types.ts";

export function SectionBlockView({ block, character, derived }: BlockViewProps) {
  if (block.kind !== "section") return null;
  switch (block.section) {
    case "abilities":
      return <AbilitiesSection character={character} derived={derived} />;
    case "combat":
      return <CombatSection character={character} derived={derived} />;
    case "companions":
      return <CompanionsSection character={character} derived={derived} />;
    case "spells":
      return <SpellsSection character={character} derived={derived} />;
    case "inventory":
      return <InventorySection character={character} derived={derived} />;
    case "features":
      return <FeaturesSection character={character} derived={derived} />;
    case "identity":
      return <IdentitySection character={character} />;
    case "level":
      return <LevelSection character={character} />;
    case "backstory":
      return <BackstorySection character={character} />;
    case "notes":
      return <NotesSection character={character} />;
  }
}
