import type { SearchHit } from "@dnd/catalog";
import { type CharacterRecord, type ContentRef, catalogRef } from "@dnd/character";
import { CatalogPicker } from "../../../../CatalogPicker/CatalogPicker.tsx";

const homebrewRefused = (hit: SearchHit) =>
  "source" in hit ? undefined : "A homebrew monster cannot be summoned";

/** A picker over the edition's catalog monsters, homebrew refused, and the one picked. */
export function SummonMonsterField({
  edition,
  monster,
  onPick,
}: {
  edition: CharacterRecord["edition"];
  monster: ContentRef | undefined;
  onPick: (monster: ContentRef) => void;
}) {
  return (
    <div>
      <CatalogPicker
        label="Monster"
        edition={edition}
        type="monster"
        unavailableReason={homebrewRefused}
        onPick={(ref) => {
          const picked = catalogRef(ref);
          if (picked) onPick(picked);
        }}
        placeholder="Search monsters…"
      />
      {monster && (
        <p className="mt-1 text-row">
          <span className="text-muted">Chosen: </span>
          <span className="font-semibold">{monster.name}</span>
        </p>
      )}
    </div>
  );
}
