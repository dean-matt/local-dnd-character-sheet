import {
  type CharacterDerived,
  type CharacterState,
  flatAmount,
  restoredState,
  type SpellBonus,
  spellEffect,
  spellHealingDice,
  spellTempHpDice,
} from "@dnd/character";

type Facts = Parameters<typeof spellHealingDice>[0] & { name: string; source?: string };

/** What the spell does to the character when it targets them: only a recorded effect whose amount the catalog gives. */
export function selfEffectOf(spell: Facts): "heal" | "tempHp" | undefined {
  const effect = spellEffect(spell);
  if (effect === "heal" && spellHealingDice(spell, spell.level) !== undefined) return "heal";
  if (effect === "tempHp" && spellTempHpDice(spell, spell.level) !== undefined) return "tempHp";
  return undefined;
}

/** Whether a temporary hit point spell has dice to roll; a flat amount has none. */
export function rollsTempHp(spell: Facts, selfEffect: "heal" | "tempHp" | undefined) {
  const dice = selfEffect === "tempHp" ? spellTempHpDice(spell, spell.level) : undefined;
  return dice !== undefined && flatAmount(dice) === undefined;
}

/** What the cast dialog's roll checkbox says. */
export function rollsLabel(attacksOrDamages: boolean, selfEffect: "heal" | "tempHp" | undefined) {
  if (attacksOrDamages) return "Roll attack and damage";
  return selfEffect === "tempHp" ? "Roll temporary hit points" : "Roll healing";
}

const points = (count: number, temporary = false) =>
  `${count} ${temporary ? "temporary " : ""}hit point${count === 1 ? "" : "s"}`;

/** The state once `total` lands on the character as `kind`, and what to say of it. */
export function landedOnSelf(
  derived: CharacterDerived,
  state: CharacterState,
  kind: "heal" | "tempHp",
  total: number,
) {
  const landed = restoredState(derived, state, { kind, others: false }, total);
  if (kind === "heal") return { state: landed.state, said: `regained ${points(landed.amount)}` };
  const held = state.hitPoints.temporary;
  const said =
    held > landed.amount
      ? `kept ${points(held, true)} over ${landed.amount}`
      : `gained ${points(landed.amount, true)}`;
  return { state: landed.state, said };
}

/** `label` naming each bonus `taken` beside it, as a roll's record carries it. */
export const spellRollLabel = (label: string, taken: readonly SpellBonus[]) =>
  taken.length === 0 ? label : `${label} (${taken.map(({ source }) => source).join(", ")})`;

/** A damage roll's label, numbering its beam where the cast makes several. */
export const spellDamageLabel = (
  name: string,
  { beam, taken }: { beam?: number; taken: readonly SpellBonus[] },
) => spellRollLabel(`${name} damage${beam === undefined ? "" : `, beam ${beam}`}`, taken);
