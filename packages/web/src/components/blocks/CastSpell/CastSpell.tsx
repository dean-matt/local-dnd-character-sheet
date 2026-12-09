import type { SheetSpell } from "@dnd/catalog";
import {
  type CharacterDefinition,
  type CharacterDerived,
  type CharacterRecord,
  type CharacterState,
  derivedValue,
  type EntryRef,
  flatAmount,
  resourceLabel,
  type SpellBonus,
  type SpellCastOption,
  spellBonuses,
  spellCast,
  spellCastOptions,
  spellDamageDice,
  spellDamageRolls,
  spellHealingDice,
  spellOngoingEffects,
  spellRoll,
  spellTempHpDice,
  spellUses,
} from "@dnd/character";
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { characterKey } from "../../../hooks/characterKeys.ts";
import { useAnnouncedStateWrite } from "../../../hooks/useAnnouncedStateWrite.ts";
import { useCharacter } from "../../../hooks/useCharacter.ts";
import { useCharacterInventory } from "../../../hooks/useCharacterInventory.ts";
import { useCharacterState } from "../../../hooks/useCharacterState.ts";
import { useConcentrationName } from "../../../hooks/useConcentrationName.ts";
import { useReplaceDefinitionAndState } from "../../../hooks/useReplaceDefinitionAndState.ts";
import { useRollAndRecord } from "../../../hooks/useRollAndRecord.ts";
import { useRolling } from "../../../hooks/useRolling.ts";
import {
  landedOnSelf,
  rollsLabel,
  rollsTempHp,
  selfEffectOf,
  spellDamageLabel,
  spellRollLabel,
} from "../../../lib/castRolls.ts";
import { TOGGLE_PILL } from "../../../lib/chipStyles.ts";
import { editInventoryEntry, type InventoryEntry } from "../../../lib/editInventoryEntry.ts";
import { castingClass, withCastingOrigin } from "../../../lib/spellCaster.ts";
import { consumedComponent } from "../../../lib/spellFacts.ts";
import { summonSpells } from "../../../lib/summonForms.ts";
import { typedRoll } from "../../../lib/typedRoll.ts";
import { Announcer } from "../../Announcer.tsx";
import { AddSummon } from "../AddSummon/AddSummon.tsx";
import { signed } from "../signed.ts";
import { CastDialog } from "./CastDialog.tsx";

type Choice = Omit<Parameters<typeof spellCast>[2], "spell"> & {
  roll: boolean;
  /** Whether the healing or temporary hit points land on the character. */
  self: boolean;
  spendEntry: number | undefined;
  /** The offered bonuses the player took, as `offerKey` keys them. */
  taken: readonly string[];
  /** The dice the player typed for the amount that lands on them, where Display has rolling off. */
  typed?: number;
};

const offerKey = (on: "damage" | "healing", { source }: SpellBonus) => `${on}|${source}`;

/**
 * `logged` is null for an amount nothing logs: one typed in, a flat one other than healing,
 * or any flat one with rolling off.
 */
type Rolled = { total: number; natural20: boolean; logged: boolean | null };

function itemCastWords(name: string, option: SpellCastOption, spend: boolean) {
  const from = `from ${option.item?.name} at level ${option.level}`;
  if (!spend || !option.item?.charges) return `Cast ${name} ${from}`;
  const { cost } = option.item.charges;
  return `Cast ${name} ${from}, spending ${cost} ${cost === 1 ? "charge" : "charges"}, ${(option.left ?? 0) - cost} left`;
}

function poolCastWords(
  name: string,
  { amount, key }: { amount: number; key: string },
  left: number | null,
  spend: boolean,
) {
  const points = resourceLabel(key).toLowerCase();
  if (!spend) return `Cast ${name}, spending no ${points}`;
  return `Cast ${name} spending ${amount} ${points}${left === null ? "" : `, ${left - amount} left`}`;
}

function castWords(name: string, { option, spend }: Choice) {
  if (option.via === "cantrip") return `Cast ${name}`;
  if (option.via === "item") return itemCastWords(name, option, spend);
  if (option.via === "ritual") return `Cast ${name} as a ritual`;
  if (option.via === "use") {
    if (!spend) return `Cast ${name}, spending no use`;
    return `Cast ${name} spending a use, ${(option.left ?? 1) - 1} left`;
  }
  if (option.pool) return poolCastWords(name, option.pool, option.left, spend);
  const slot = option.via === "pact" ? "the pact slot" : `a level ${option.level} slot`;
  if (!spend) return `Cast ${name} at level ${option.level}, spending no slot`;
  const used = option.use ? ", spending a use" : "";
  return `Cast ${name} with ${slot}, ${(option.left ?? 1) - 1} left${used}`;
}

const spellRef = (spell: SheetSpell): EntryRef | undefined => {
  if (spell.source) return { name: spell.name, source: spell.source };
  return spell.homebrewId ? { homebrewId: spell.homebrewId } : undefined;
};

/** The class's attack bonus where the spell names its class, else the first casting class's; undefined for a character with none. */
function attackBonus(derived: CharacterDerived, spell: SheetSpell) {
  const caster = castingClass(derived, spell);
  return caster && derivedValue(caster.attackBonus);
}

type Edit = (definition: CharacterDefinition) => CharacterDefinition;

/** The inventory edits a cast writes with its state: the consumed component used up, and the id an item's charges are kept under. */
function inventoryEdits(
  paid: { index: number; drawn: InventoryEntry } | undefined,
  identified: Edit | undefined,
): Edit[] {
  const spent: Edit[] = paid
    ? [
        (latest) =>
          editInventoryEntry(latest, paid.index, paid.drawn, (entry) =>
            entry.quantity > 1 ? { ...entry, quantity: entry.quantity - 1 } : null,
          ),
      ]
    : [];
  return identified ? [...spent, identified] : spent;
}

/**
 * An item entry that counts charges has no `id` until one is spent, so a cast that spends them
 * gives it one in the same write: the option carrying it, and the edit that stores it.
 */
function itemIdentity(
  { option, spend }: Choice,
  entryAt: (index: number) => { drawn: InventoryEntry } | undefined,
) {
  const { item } = option;
  if (option.via !== "item" || !item?.charges || item.id || !spend) return undefined;
  const drawn = entryAt(item.entry)?.drawn;
  if (!drawn) return undefined;
  const id = crypto.randomUUID();
  return {
    option: { ...option, item: { ...item, id } },
    identified: ((latest) =>
      editInventoryEntry(latest, item.entry, drawn, (entry) => ({
        ...entry,
        id: entry.id ?? id,
      }))) satisfies Edit,
  };
}

/**
 * The Cast button of a spell on the sheet and the dialog it opens. The cast's spend and
 * concentration land in one state write, so one undo reverses them; a consumed component
 * spent from the inventory joins that write, one request and one undo entry; an entry at
 * quantity 1 is removed, since a quantity is at least 1. The outcome is announced once it
 * lands. A cast that changes nothing writes nothing and is announced alone.
 * The dialog can add the spell's attack and damage rolls, made at the level it is cast at, or
 * at the character's level for a cantrip, one damage roll for each beam it makes, and logged
 * once the cast lands; a natural 20 on the attack is announced as a critical hit and doubles the
 * damage dice of every beam.
 * A cast of a spell that summons a creature then opens the summon dialog on that spell at the
 * level cast; the summon is a write of its own, so cancelling leaves the cast spent.
 * A recorded healing or temporary hit point spell can land on the character: its roll is made
 * first, and the amount lands with the cast in the one write, so one undo reverses both. A spell
 * with a recorded ongoing effect can be cast on the character too: the effect starts in that one
 * write, ending with the concentration it holds.
 * Neither the Cast button nor the dialog's Cast starts another cast until the last cast's rolls
 * settle. Dismissing the dialog while a cast on the character rolls cancels it: the rolls stay
 * logged, and nothing is spent or lands.
 */
export function CastSpell({
  characterId,
  derived,
  spell,
  characterLevel,
  waiveComponents,
}: {
  characterId: string;
  derived: CharacterDerived;
  characterLevel: number;
  /** The table's house rule that ignores material components. */
  waiveComponents: boolean;
  spell: Extract<SheetSpell, { resolved: true }>;
}) {
  const [open, setOpen] = useState(false);
  const [refused, setRefused] = useState<string>();
  const [summonAt, setSummonAt] = useState<number>();
  const [casting, setCasting] = useState(false);
  // A second press can land before the first one's render marks the cast busy.
  const castRunning = useRef(false);
  // A dialog dismissed while the cast on the character rolls cancels it before anything lands.
  const dismissed = useRef(false);
  const character = useCharacter(characterId).data;
  const summons = summonSpells([spell])[0];
  const button = useRef<HTMLButtonElement>(null);
  const state = useCharacterState(characterId);
  const replace = useAnnouncedStateWrite(characterId);
  const both = useReplaceDefinitionAndState(characterId);
  const queryClient = useQueryClient();
  const consumed = waiveComponents ? undefined : consumedComponent(spell.components);
  const inventory = useCharacterInventory(characterId, open && consumed !== undefined);
  const stored = state.data?.state;
  const held = useConcentrationName(stored?.concentration ?? null);
  const rolling = useRolling();
  const attackRoll = useRollAndRecord(characterId);
  const damageRoll = useRollAndRecord(characterId);
  const healingRoll = useRollAndRecord(characterId);
  const tempHpRoll = useRollAndRecord(characterId);
  const bonus = spell.attack ? attackBonus(derived, spell) : undefined;
  const damages = spellDamageDice(spell, spell.level, characterLevel) !== undefined;
  const heals = spellHealingDice(spell, spell.level) !== undefined;
  const selfEffect = selfEffectOf(spell);
  const effects = spellOngoingEffects(spell);
  const rolls = bonus !== undefined || damages || heals || rollsTempHp(spell, selfEffect);
  const offers = (["damage", "healing"] as const).flatMap((on) =>
    spellBonuses(derived.spellModifiers, withCastingOrigin(derived, spell), on, spell.level)
      .filter(({ offer }) => offer !== null)
      .map((each) => ({ key: offerKey(on, each), ...each })),
  );
  const options: SpellCastOption[] = stored
    ? spellCastOptions({ ...spell, uses: spellUses(spell, derived) }, derived, stored)
    : [];
  const ref = spellRef(spell);
  const entries = (inventory.data?.items ?? []).map((item, index) => ({
    index,
    label: `${item.name} (${item.quantity})`,
  }));

  function close() {
    setOpen(false);
    button.current?.focus();
  }

  function dismiss() {
    dismissed.current = true;
    close();
  }

  function rolled(
    hook: typeof attackRoll,
    notation: string,
    label: string,
    type: "spell-attack" | "spell-damage" | "healing" | "temporary-hp",
    critical = false,
    terms?: { source: string; value: number }[],
    typed?: number,
  ) {
    const flat = flatAmount(notation);
    // A flat healing amount, such as Heal's 70, is logged so the bonuses it took are named.
    if (flat !== undefined && (type !== "healing" || !rolling)) {
      return Promise.resolve<Rolled>({ total: flat, natural20: false, logged: null });
    }
    if (!rolling) {
      const taken = type === "healing" || type === "temporary-hp" ? typed : undefined;
      return Promise.resolve<Rolled | undefined>(
        taken === undefined
          ? undefined
          : { total: typedRoll(notation, taken).total, natural20: false, logged: null },
      );
    }
    return new Promise<Rolled | undefined>((resolve) => {
      const failed = hook.roll(
        notation,
        { label, type, origin: spell.name, critical, ...(terms?.length && { terms }) },
        (made, logged) =>
          resolve({
            total: made.total,
            natural20: made.dice.find((die) => die.kept)?.value === 20 && type === "spell-attack",
            logged,
          }),
      );
      if (failed) resolve(undefined);
    });
  }

  function healingOf(level: number, healed: SpellBonus[]) {
    const base = spellHealingDice(spell, level);
    if (!base) return undefined;
    const caster = castingClass(derived, spell);
    const ability =
      spell.healingModifier && caster
        ? [
            {
              source: "Spellcasting ability",
              value: derivedValue(derived.abilityModifiers[caster.ability]),
            },
          ]
        : [];
    return spellRoll(base, healed, ability);
  }

  async function rollHealing(level: number, healed: SpellBonus[], typed?: number) {
    const roll = healingOf(level, healed);
    if (!roll) return undefined;
    return rolled(
      healingRoll,
      roll.notation,
      spellRollLabel(`${spell.name} healing`, healed),
      "healing",
      false,
      roll.terms,
      typed,
    );
  }

  /** The dice the player types where rolling is off and the spell lands on them; none for a flat amount. */
  function typedNotation(level: number, takenKeys: readonly string[]) {
    const notation =
      selfEffect === "heal"
        ? healingOf(
            level,
            spellBonuses(
              derived.spellModifiers,
              withCastingOrigin(derived, spell),
              "healing",
              level,
            ).filter(
              (each) => each.offer === null || takenKeys.includes(offerKey("healing", each)),
            ),
          )?.notation
        : selfEffect === "tempHp"
          ? spellTempHpDice(spell, level)
          : undefined;
    return notation !== undefined && flatAmount(notation) === undefined ? notation : undefined;
  }

  /** The temporary hit points a spell that grants them on the character rolls; none for another spell. */
  async function rollTempHp(level: number, typed?: number) {
    const notation = selfEffect === "tempHp" ? spellTempHpDice(spell, level) : undefined;
    if (!notation) return undefined;
    return rolled(
      tempHpRoll,
      notation,
      `${spell.name} temporary hit points`,
      "temporary-hp",
      false,
      undefined,
      typed,
    );
  }

  const words = (name: string, roll: Rolled | undefined) =>
    roll && `${name} ${roll.total}${roll.logged === false ? ", not logged" : ""}`;

  /** The damage rolled one beam at a time, each beam's total as the announcement says it. */
  async function rollDamage(level: number, hurt: SpellBonus[], critical?: boolean) {
    const base = spellDamageDice(spell, level, characterLevel);
    if (!base || !rolling) return [];
    const said = [];
    for (const each of spellDamageRolls(spell, base, hurt, characterLevel)) {
      const made = await rolled(
        damageRoll,
        each.notation,
        spellDamageLabel(spell.name, each),
        "spell-damage",
        critical,
        each.terms,
      );
      said.push(words(each.beam === undefined ? "damage" : `beam ${each.beam} damage`, made));
    }
    return said;
  }

  async function rollParts(choice: Choice) {
    const level = choice.option.level;
    const applied = (on: "damage" | "healing") =>
      spellBonuses(derived.spellModifiers, withCastingOrigin(derived, spell), on, level).filter(
        (each) => each.offer === null || choice.taken.includes(offerKey(on, each)),
      );
    const hit =
      bonus === undefined || !rolling
        ? undefined
        : await rolled(attackRoll, `1d20${signed(bonus)}`, `${spell.name} attack`, "spell-attack");
    const damageSaid = await rollDamage(level, applied("damage"), hit?.natural20);
    const healing = await rollHealing(level, applied("healing"), choice.typed);
    const temporary = await rollTempHp(level, choice.typed);
    const amount = healing ?? temporary;
    const landing = selfEffect && amount ? { kind: selfEffect, total: amount.total } : undefined;
    return {
      said: [
        words("attack", hit),
        hit?.natural20 ? "critical hit" : undefined,
        ...damageSaid,
        words("healing", healing),
        words("temporary hit points", temporary),
      ].filter((part) => part !== undefined),
      landing,
    };
  }

  async function announceRolls(choice: Choice, text: string) {
    const { said } = await rollParts(choice);
    if (said.length > 0) replace.announce(`${text}; ${said.join(", ")}`);
  }

  /** The entry at `index` as the sheet drew it and its shown name, or undefined where it is gone. */
  function entryAt(index: number) {
    const drawn = queryClient.getQueryData<CharacterRecord>(characterKey(characterId))?.definition
      .inventory[index];
    return drawn && { index, drawn, name: inventory.data?.items[index]?.name ?? "item" };
  }

  /** Writes `after` and each inventory edit in one request and one undo entry. */
  async function writeEdited(after: CharacterState, edits: readonly Edit[]) {
    if (replace.writing) return false;
    try {
      await both.mutateAsync({
        state: after,
        edit: (latest) => edits.reduce((definition, edit) => edit(definition), latest),
      });
    } catch {
      return false;
    }
    return true;
  }

  function castText(choice: Choice, ended: boolean, spentName: string | undefined) {
    const parts = [castWords(spell.name, choice)];
    if (choice.concentrate) parts.push(`concentrating on ${spell.name}`);
    if (choice.effect) parts.push(`${choice.effect} running on you`);
    if (ended && held) parts.push(`${held} ended`);
    if (spentName) parts.push(`spent one ${spentName}`);
    return parts.join("; ");
  }

  async function land(after: CharacterState, text: string, edits: readonly Edit[]) {
    if (edits.length > 0) {
      if (!(await writeEdited(after, edits))) return false;
      replace.announce(text);
      return true;
    }
    if (after !== stored) return replace.write(after, text);
    replace.announce(text);
    return true;
  }

  async function cast(choice: Choice) {
    if (castRunning.current) return;
    castRunning.current = true;
    dismissed.current = false;
    setCasting(true);
    try {
      await castOnce(choice);
    } finally {
      castRunning.current = false;
      setCasting(false);
    }
  }

  async function castOnce(choice: Choice) {
    if (!stored || !ref) return;
    both.reset();
    setRefused(undefined);
    const identity = itemIdentity(choice, entryAt);
    const { state: after, ended } = spellCast(derived, stored, {
      spell: ref,
      ...choice,
      option: identity?.option ?? choice.option,
    });
    const { spendEntry: index } = choice;
    const paid = index === undefined ? undefined : entryAt(index);
    if (index !== undefined && !paid) {
      setRefused("that item is no longer in the inventory");
      return;
    }
    const said = castText(choice, ended !== null, paid?.name);
    const edits = inventoryEdits(paid, identity?.identified);
    if (choice.self && selfEffect) return castOnSelf(choice, after, said, edits);
    if (await land(after, said, edits)) await landed(choice, said);
  }

  /** The cast's spend and the rolled amount landing on the character, written once. */
  async function castOnSelf(
    choice: Choice,
    after: CharacterState,
    said: string,
    edits: readonly Edit[],
  ) {
    const { said: rolls, landing } = await rollParts(choice);
    if (dismissed.current) return;
    if (!landing) return setRefused("the amount could not be rolled, so nothing was cast");
    const result = landedOnSelf(derived, after, landing.kind, landing.total);
    const text = [said, result.said, ...rolls].filter((part) => part !== undefined).join("; ");
    if (await land(result.state, text, edits)) await landed(choice, text, false);
  }

  async function landed(choice: Choice, text: string, rollAfter = true) {
    close();
    if (summons) setSummonAt(choice.option.level);
    if (choice.roll && rollAfter) await announceRolls(choice, text);
  }

  if (!ref) return null;
  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={`Cast ${spell.name}`}
        aria-disabled={!stored || casting || undefined}
        onClick={() => stored && !casting && setOpen(true)}
        className={`${TOGGLE_PILL} border-border bg-surface text-ink aria-disabled:cursor-wait aria-disabled:opacity-50`}
      >
        Cast
      </button>
      {open && (
        <CastDialog
          name={spell.name}
          level={spell.level}
          concentration={spell.concentration}
          rolls={rolls}
          typedNotation={typedNotation}
          rollsLabel={rollsLabel(bonus !== undefined || damages, selfEffect)}
          selfEffect={selfEffect}
          effects={effects}
          offers={offers}
          options={options}
          held={held}
          consumed={consumed}
          inventory={entries}
          busy={replace.writing}
          casting={casting}
          error={refused ?? (both.error ?? replace.error)?.message}
          onCast={cast}
          onClose={dismiss}
        />
      )}
      <Announcer announced={replace.announced} />
      {summons && character && (
        <AddSummon
          character={character}
          open={summonAt !== undefined}
          spell={summons}
          level={summonAt}
          onClose={() => {
            setSummonAt(undefined);
            button.current?.focus();
          }}
        />
      )}
    </>
  );
}
