import type { SheetItem } from "@dnd/catalog";
import { renamedAt } from "../../../../lib/renamed.ts";
import { shownName } from "../../../../lib/shownName.ts";
import { ListRow } from "../../../ListRow/ListRow.tsx";
import { NotFoundTag } from "../../../NotFoundTag.tsx";
import { RemoveButton } from "../../../RemoveButton.tsx";
import { ItemMarks } from "./ItemMarks.tsx";
import { MergedNote } from "./MergedNote.tsx";

/**
 * `index` is the item's place in the definition, which names its field in the report. `busy`
 * marks Remove disabled while the list drops clicks. `merged` names the form the item merged into.
 */
export function UnresolvedItemRow({
  item,
  index,
  characterId,
  busy,
  merged,
  onRemove,
}: {
  item: Extract<SheetItem, { resolved: false }>;
  index: number;
  characterId: string;
  busy: boolean;
  merged: string | null;
  onRemove: () => void;
}) {
  const variant = item.variant
    ? `, as ${shownName(item.variant.name)} (${item.variant.source})`
    : "";
  return (
    <ListRow
      name={`${item.name}${variant}${item.quantity > 1 ? ` ×${item.quantity}` : ""}`}
      source={item.source}
      chips={
        <>
          <ItemMarks item={item} />
          <NotFoundTag
            characterId={characterId}
            homebrew={item.source === undefined}
            renamed={renamedAt(`inventory[${index}].ref`, `inventory[${index}].variant`)}
          />
        </>
      }
      actions={merged ? <MergedNote form={merged} /> : undefined}
      remove={<RemoveButton name={item.name} onRemove={onRemove} busy={busy} />}
    />
  );
}
