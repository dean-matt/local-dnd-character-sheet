import type { SheetItem } from "@dnd/catalog";
import { ABILITIES, ABILITY_LABEL } from "@dnd/character";
import { signed } from "../../signed.ts";

const list = new Intl.ListFormat("en", { style: "long", type: "conjunction" });

/**
 * What a merged `item` stops adding to the sheet's numbers, as the suffix its merged note
 * reads, such as "; its +1 is off". Empty for an item that changes none: one not worn, or not
 * attuned where it must be, unless it is a carried weapon with a bonus of its own.
 */
export function lostEffects(item: Extract<SheetItem, { resolved: true }>): string {
  const worn = item.equipped && (item.attuned || !item.requiresAttunement);
  const { armor, weapon, grants } = item;
  const ac =
    worn && armor ? [armor.category === "shield" ? `${signed(armor.armorClass)} AC` : "AC"] : [];
  const rolls = item.carried && weapon ? [weapon.bonus.attack, weapon.bonus.damage] : [];
  const bonuses = [...new Set([...rolls, ...(worn ? grants.bonuses : [])])]
    .filter((value) => value !== 0)
    .sort((a, b) => a - b)
    .map(signed);
  const scores = worn
    ? ABILITIES.flatMap((ability) => {
        const set = grants.abilities.static[ability];
        const raise = grants.abilities.bonus[ability];
        return [
          ...(set === undefined ? [] : [`${ABILITY_LABEL[ability]} ${set}`]),
          ...(raise === undefined ? [] : [`${signed(raise)} ${ABILITY_LABEL[ability]}`]),
        ];
      })
    : [];
  const lost = [...ac, ...bonuses, ...scores, ...(worn && grants.speed ? ["speed"] : [])];
  if (lost.length === 0) return "";
  return `; its ${list.format(lost)} ${lost.length > 1 ? "are" : "is"} off`;
}
