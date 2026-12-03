import type { SheetSpell } from "@dnd/catalog";
import {
  type CharacterDerived,
  type CharacterRecord,
  type CharacterState,
  derivedValue,
  type EntryRef,
  entryKey,
  resourceLabel,
  type SpellBonus,
  type SpellCastOption,
  spellBonuses,
  spellCast,
  spellCastOptions,
  spellDamageDice,
  spellHealingDice,
  spellRoll,
  spellUses,
} from "@dnd/character";
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { characterKey } from "../../../../../hooks/characterKeys.ts";
import { useAnnouncedStateWrite } from "../../../../../hooks/useAnnouncedStateWrite.ts";
import { useCharacter } from "../../../../../hooks/useCharacter.ts";
import { useCharacterInventory } from "../../../../../hooks/useCharacterInventory.ts";
import { useCharacterState } from "../../../../../hooks/useCharacterState.ts";
import { useConcentrationName } from "../../../../../hooks/useConcentrationName.ts";
import { useReplaceDefinitionAndState } from "../../../../../hooks/useReplaceDefinitionAndState.ts";
import { useRollAndRecord } from "../../../../../hooks/useRollAndRecord.ts";
import { TOGGLE_PILL } from "../../../../../lib/chipStyles.ts";
import { editInventoryEntry, type InventoryEntry } from "../../../../../lib/editInventoryEntry.ts";
import { consumedComponent } from "../../../../../lib/spellFacts.ts";
import { summonSpells } from "../../../../../lib/summonForms.ts";
import { Announcer } from "../../../../Announcer.tsx";
import { AddSummon } from "../../../AddSummon/AddSummon.tsx";
import { signed } from "../../../signed.ts";
import { CastDialog } from "./CastDialog.tsx";

type Choice = Omit<Parameters<typeof spellCast>[2], "spell"> & {
  roll: boolean;
  spendEntry: number | undefined;
  /** The offered bonuses the player took, as `offerKey` keys them. */
  taken: readonly string[];
};

const offerKey = (on: "damage" | "healing", { source }: SpellBonus) => `${on}|${source}`;

type Rolled = { total: number; natural20: boolean; logged: boolean };

function castWords(name: string, { option, spend }: Choice) {
  if (option.via === "cantrip") return `Cast ${name}`;
  if (option.via === "ritual") return `Cast ${name} as a ritual`;
  if (option.via === "use") {
    if (!spend) return `Cast ${name}, spending no use`;
    return `Cast ${name} spending a use, ${(option.left ?? 1) - 1} left`;
  }
  if (option.pool) {
    const { amount, key } = option.pool;
    const points = resourceLabel(key).toLowerCase();
    if (!spend) return `Cast ${name}, spending no ${points}`;
    return `Cast ${name} spending ${amount} ${points}${option.left === null ? "" : `, ${option.left - amount} left`}`;
  }
  const slot = option.via === "pact" ? "the pact slot" : `a level ${option.level} slot`;
  if (!spend) return `Cast ${name} at level ${option.level}, spending no slot`;
  const used = option.use ? ", spending a use" : "";
  return `Cast ${name} with ${slot}, ${(option.left ?? 1) - 1} left${used}`;
}

const spellRef = (spell: SheetSpell): EntryRef | undefined => {
  if (spell.source) return { name: spell.name, source: spell.source };
  return spell.homebrewId ? { homebrewId: spell.homebrewId } : undefined;
};

/** The casting class the spell names, else the first one; undefined for a character with none. */
function casterOf(derived: CharacterDerived, spell: SheetSpell) {
  const key = spell.origin && entryKey(spell.origin);
  return (
    derived.spellcasting.find((each) => entryKey(each.class) === key) ?? derived.spellcasting[0]
  );
}

/** The spell with the class it is cast from as its origin, so a class-filtered bonus reaches a spell that names none. */
function bonusFacts<T extends SheetSpell>(derived: CharacterDerived, spell: T) {
  const held = casterOf(derived, spell)?.class;
  const origin = spell.origin ?? (held && "source" in held ? held : undefined);
  return { ...spell, origin };
}

/** The class's attack bonus where the spell names its class, else the first casting class's; undefined for a character with none. */
function attackBonus(derived: CharacterDerived, spell: SheetSpell) {
  const caster = casterOf(derived, spell);
  return caster && derivedValue(caster.attackBonus);
}

/**
 * The Cast button of a spell on the sheet and the dialog it opens. The cast's spend and
 * concentration land in one state write, so one undo reverses them; a consumed component
 * spent from the inventory joins that write, one request and one undo entry; an entry at
 * quantity 1 is removed, since a quantity is at least 1. The outcome is announced once it
 * lands. A cast that changes nothing writes nothing and is announced alone.
 * The dialog can add the spell's attack and damage rolls, made at the level it is cast at, or
 * at the character's level for a cantrip, and logged once the cast lands; a natural 20 on the
 * attack is announced as a critical hit and doubles the damage dice.
 * A cast of a spell that summons a creature then opens the summon dialog on that spell at the
 * level cast; the summon is a write of its own, so cancelling leaves the cast spent.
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
  const [gone, setGone] = useState(false);
  const [summonAt, setSummonAt] = useState<number>();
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
  const attackRoll = useRollAndRecord(characterId);
  const damageRoll = useRollAndRecord(characterId);
  const healingRoll = useRollAndRecord(characterId);
  const bonus = spell.attack ? attackBonus(derived, spell) : undefined;
  const damages = spellDamageDice(spell, spell.level, characterLevel) !== undefined;
  const heals = spellHealingDice(spell, spell.level) !== undefined;
  const rolls = bonus !== undefined || damages || heals;
  const offers = (["damage", "healing"] as const).flatMap((on) =>
    spellBonuses(derived.spellModifiers, bonusFacts(derived, spell), on, spell.level)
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

  function rolled(
    hook: typeof attackRoll,
    notation: string,
    label: string,
    type: "spell-attack" | "spell-damage" | "healing",
    critical = false,
    terms?: { source: string; value: number }[],
  ) {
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

  async function rollParts(choice: Choice) {
    const level = choice.option.level;
    const base = spellDamageDice(spell, level, characterLevel);
    const applied = (on: "damage" | "healing") =>
      spellBonuses(derived.spellModifiers, bonusFacts(derived, spell), on, level).filter(
        (each) => each.offer === null || choice.taken.includes(offerKey(on, each)),
      );
    const named = (label: string, taken: SpellBonus[]) =>
      taken.length === 0 ? label : `${label} (${taken.map(({ source }) => source).join(", ")})`;
    const hit =
      bonus === undefined
        ? undefined
        : await rolled(attackRoll, `1d20${signed(bonus)}`, `${spell.name} attack`, "spell-attack");
    const hurt = applied("damage");
    const damageRolled = base && spellRoll(base, hurt);
    const damage = damageRolled
      ? await rolled(
          damageRoll,
          damageRolled.notation,
          named(`${spell.name} damage`, hurt),
          "spell-damage",
          hit?.natural20,
          damageRolled.terms,
        )
      : undefined;
    const healed = applied("healing");
    const healBase = spellHealingDice(spell, level);
    const caster = casterOf(derived, spell);
    const healRolled =
      healBase &&
      spellRoll(
        healBase,
        healed,
        spell.healingModifier && caster
          ? [
              {
                source: "Spellcasting ability",
                value: derivedValue(derived.abilityModifiers[caster.ability]),
              },
            ]
          : [],
      );
    const healing = healRolled
      ? await rolled(
          healingRoll,
          healRolled.notation,
          named(`${spell.name} healing`, healed),
          "healing",
          false,
          healRolled.terms,
        )
      : undefined;
    const words = (name: string, roll: Rolled | undefined) =>
      roll && `${name} ${roll.total}${roll.logged ? "" : ", not logged"}`;
    return [
      words("attack", hit),
      hit?.natural20 ? "critical hit" : undefined,
      words("damage", damage),
      words("healing", healing),
    ].filter((part) => part !== undefined);
  }

  async function announceRolls(choice: Choice, text: string) {
    const results = await rollParts(choice);
    if (results.length > 0) replace.announce(`${text}; ${results.join(", ")}`);
  }

  /** The entry at `index` as the sheet drew it and its shown name, or undefined where it is gone. */
  function entryAt(index: number) {
    const drawn = queryClient.getQueryData<CharacterRecord>(characterKey(characterId))?.definition
      .inventory[index];
    return drawn && { drawn, name: inventory.data?.items[index]?.name ?? "item" };
  }

  async function writeWithEntry(after: CharacterState, index: number, drawn: InventoryEntry) {
    if (replace.writing) return false;
    try {
      await both.mutateAsync({
        state: after,
        edit: (latest) =>
          editInventoryEntry(latest, index, drawn, (entry) =>
            entry.quantity > 1 ? { ...entry, quantity: entry.quantity - 1 } : null,
          ),
      });
    } catch {
      return false;
    }
    return true;
  }

  function castText(choice: Choice, ended: boolean, spentName: string | undefined) {
    const parts = [castWords(spell.name, choice)];
    if (choice.concentrate) parts.push(`concentrating on ${spell.name}`);
    if (ended && held) parts.push(`${held} ended`);
    if (spentName) parts.push(`spent one ${spentName}`);
    return parts.join("; ");
  }

  async function land(
    after: CharacterState,
    text: string,
    paid: { index: number; drawn: InventoryEntry } | undefined,
  ) {
    if (paid) {
      if (!(await writeWithEntry(after, paid.index, paid.drawn))) return false;
      replace.announce(text);
      return true;
    }
    if (after !== stored) return replace.write(after, text);
    replace.announce(text);
    return true;
  }

  async function cast(choice: Choice) {
    if (!stored || !ref) return;
    both.reset();
    setGone(false);
    const { state: after, ended } = spellCast(derived, stored, { spell: ref, ...choice });
    const { spendEntry: index } = choice;
    const entry = index === undefined ? undefined : entryAt(index);
    if (index !== undefined && !entry) {
      setGone(true);
      return;
    }
    const text = castText(choice, ended !== null, entry?.name);
    const paid = index !== undefined && entry ? { index, drawn: entry.drawn } : undefined;
    if (await land(after, text, paid)) await landed(choice, text);
  }

  async function landed(choice: Choice, text: string) {
    close();
    if (summons) setSummonAt(choice.option.level);
    if (choice.roll) await announceRolls(choice, text);
  }

  if (!ref) return null;
  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={`Cast ${spell.name}`}
        aria-disabled={!stored || undefined}
        onClick={() => stored && setOpen(true)}
        className={`${TOGGLE_PILL} border-border bg-surface text-ink`}
      >
        Cast
      </button>
      {open && (
        <CastDialog
          name={spell.name}
          level={spell.level}
          concentration={spell.concentration}
          rolls={rolls}
          rollsLabel={bonus !== undefined || damages ? "Roll attack and damage" : "Roll healing"}
          offers={offers}
          options={options}
          held={held}
          consumed={consumed}
          inventory={entries}
          busy={replace.writing}
          error={
            gone
              ? "that item is no longer in the inventory"
              : (both.error ?? replace.error)?.message
          }
          onCast={cast}
          onClose={close}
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
