import type { CharacterDerived } from "./characterDerived.ts";
import { namesPool, resourceLabel, withClassResource } from "./classResources.ts";
import { concentrationStarted } from "./concentration.ts";
import { classResourceKey } from "./keys.ts";
import { effectRemoved, effectStarted } from "./ongoingEffects.ts";
import type { EntryRef } from "./refs.ts";
import { sheetState } from "./rest.ts";
import { ongoingEffectOf } from "./spellOngoingEffects.ts";
import {
  type CharacterState,
  type Concentration,
  featureUsesSpent,
  itemChargesSpent,
  withFeatureUse,
} from "./state.ts";

type Sheet = Pick<CharacterDerived, "hitDice" | "spellSlots" | "pactSlots" | "classResources">;

/**
 * How a spell is cast: with a slot of `level`, with the pact slot at its `level`, as a ritual
 * at the spell's own level, as a cantrip at 0, by spending `pool.amount` from a class pool at
 * the spell's own level, or by spending one of the `use.count` casts a feature gives it, keyed
 * `use.key` in the state's `featureUses`, with no slot or, where a pact slot option carries a
 * `use`, with that slot too. `left` counts the slots, the pool's points or the uses left, and
 * is null where the cast spends none or the pool is unlimited.
 */
export type SpellCastOption = {
  via: "slot" | "pact" | "ritual" | "cantrip" | "pool" | "use" | "item";
  level: number;
  left: number | null;
  pool?: { class: EntryRef; key: string; amount: number };
  use?: { key: string; count: number; left: number };
  item?: ItemCastOption;
};

/**
 * An equipped item's cast: the inventory `entry` and its `name`, its `id` where the entry has
 * one, and the save `dc` it prints. A cast spends `charges.cost` of its `max`, or one of the
 * casts `uses.key` counts, or nothing; `left` on the option counts the charges or casts left.
 */
type ItemCastOption = {
  entry: number;
  name: string;
  id?: string;
  dc?: number;
  charges?: { cost: number; max: number };
  uses?: { key: string; count: number };
};

/**
 * The casts a grantor limits a spell to, by the key of its entry in the state's `featureUses`:
 * each is made without a slot, or with the pact slot where `slot` says so.
 */
type SpellUses = { key: string; count: number; slot?: true };

/**
 * The casts without a slot a spell has: those its grantor gives it, or the uses a held class
 * feature counts that the spell was picked for, such as one of a Warlock's Mystic Arcanum.
 */
export function spellUses(
  spell: {
    uses?: SpellUses;
    pickedFor?: { kind: string; ref: { name: string; source: string }; level?: number };
  },
  derived: Pick<CharacterDerived, "limitedUses">,
): SpellUses | undefined {
  if (spell.uses) return spell.uses;
  const { pickedFor } = spell;
  if (pickedFor?.kind !== "classFeature") return undefined;
  const held = derived.limitedUses.find(
    ({ feature, origin, part, level }) =>
      (origin === "class" || origin === "subclass") &&
      !part &&
      feature.name === pickedFor.ref.name &&
      feature.source === pickedFor.ref.source &&
      level === pickedFor.level,
  );
  return held && { key: held.key, count: held.count };
}

/** What casting a granted spell spends, such as 2 Ki. */
type SpellCost = { amount: number; resource: string };

/** The cast a granted spell's cost offers: spending that many points of the class pool it names, where the sheet counts one. A sheet with two pools of the same name offers the first only. */
function poolCast(
  spell: { level: number; cost?: SpellCost },
  sheet: CharacterState,
  derived: Sheet,
): SpellCastOption[] {
  const { cost } = spell;
  if (!cost) return [];
  const pool = derived.classResources.find((each) => namesPool(cost.resource, each.key));
  const held =
    pool && sheet.classResources.find((each) => classResourceKey(each) === classResourceKey(pool));
  if (!pool || !held) return [];
  return [
    {
      via: "pool",
      level: spell.level,
      left: held.maximum === null ? null : held.maximum - held.expended,
      pool: { class: pool.class, key: pool.key, amount: cost.amount },
    },
  ];
}

/** One way an equipped item casts a spell, as the spells endpoint lists it. */
type ItemCastFacts = {
  item: string;
  entry: number;
  id?: string | undefined;
  level: number;
  dc?: number | undefined;
  spend:
    | { kind: "free" }
    | { kind: "charges"; cost: number; max: number; extra?: number | undefined }
    | { kind: "uses"; key: string; count: number };
};

/** The casts an equipped item offers of a spell, each at the level the item casts it, and one more level for each extra charge it lets a cast take. */
function itemCasts(spell: { itemCasts?: readonly ItemCastFacts[] }, state: CharacterState) {
  return (spell.itemCasts ?? []).flatMap(({ item, entry, id, level, dc, spend }) => {
    const named = { entry, name: item, ...(id && { id }), ...(dc !== undefined && { dc }) };
    if (spend.kind === "charges") {
      const spent = id ? itemChargesSpent(state, id, spend.max) : 0;
      return Array.from({ length: (spend.extra ?? 0) + 1 }, (_, more): SpellCastOption => {
        const charges = { cost: spend.cost + more, max: spend.max };
        return {
          via: "item",
          level: level + more,
          left: spend.max - spent,
          item: { ...named, charges },
        };
      });
    }
    if (spend.kind === "uses") {
      const uses = { key: spend.key, count: spend.count };
      const left = spend.count - featureUsesSpent(state, spend.key, spend.count);
      return [{ via: "item", level, left, item: { ...named, uses } } satisfies SpellCastOption];
    }
    return [{ via: "item", level, left: null, item: named } satisfies SpellCastOption];
  });
}

/**
 * Every way `spell` can be cast on the sheet: an item that casts it offers its own cast first,
 * at the level it prints; a cantrip spends nothing; any other spell takes
 * a cast by the feature's uses first where it has `uses`, the feature's own pool cast where it
 * has a `cost` in a pool the sheet counts, then each slot
 * level the sheet shows from its own up, the pact slot where its level reaches the spell's, and
 * a ritual cast where the spell is a ritual, whatever the character's class. An option with
 * none left is listed, so the sheet can refuse it by name.
 */
export function spellCastOptions(
  spell: {
    level: number;
    ritual: boolean;
    granted?: boolean;
    cost?: SpellCost;
    uses?: SpellUses;
    itemCasts?: readonly ItemCastFacts[];
  },
  derived: Sheet,
  state: CharacterState,
): SpellCastOption[] {
  if (spell.level === 0) {
    return [...itemCasts(spell, state), { via: "cantrip", level: 0, left: null }];
  }
  return [...itemCasts(spell, state), ...slotCastOptions(spell, derived, state)];
}

function slotCastOptions(
  spell: {
    level: number;
    ritual: boolean;
    granted?: boolean;
    cost?: SpellCost;
    uses?: SpellUses;
  },
  derived: Sheet,
  state: CharacterState,
): SpellCastOption[] {
  const sheet = sheetState(derived, state);
  const left = (slot: { total: number; expended: number }) => slot.total - slot.expended;
  const slots = sheet.spellSlots
    .filter((slot) => slot.level >= spell.level && slot.total > 0)
    .map((slot): SpellCastOption => ({ via: "slot", level: slot.level, left: left(slot) }));
  const pact = sheet.pactSlots;
  const pactCast: SpellCastOption[] =
    pact && pact.level >= spell.level && pact.total > 0
      ? [{ via: "pact", level: pact.level, left: left(pact) }]
      : [];
  const ritual: SpellCastOption[] = spell.ritual
    ? [{ via: "ritual", level: spell.level, left: null }]
    : [];
  const { uses } = spell;
  const use = uses && {
    key: uses.key,
    count: uses.count,
    left: uses.count - featureUsesSpent(state, uses.key, uses.count),
  };
  if (!uses || !use) return [...poolCast(spell, sheet, derived), ...slots, ...pactCast, ...ritual];
  if (!uses.slot) {
    const free: SpellCastOption = { via: "use", level: spell.level, left: use.left, use };
    return [free, ...poolCast(spell, sheet, derived), ...slots, ...pactCast, ...ritual];
  }
  const limited = pactCast.map((option) => ({ ...option, use }));
  return spell.granted ? limited : [...slots, ...pactCast, ...ritual, ...limited];
}

/**
 * The state after casting `spell` by `option`: the slot spent where `spend` is set, and
 * concentration on the spell at the option's level where `concentrate` is set, with the
 * concentration that ended to make room, or null. Where `effect` names one of the spell's
 * ongoing effects, it runs on the character, begun afresh if it already ran. Throws a
 * RangeError where a spend finds no slot left or the spell records no such effect.
 */
export function spellCast(
  derived: Sheet,
  state: CharacterState,
  cast: {
    spell: EntryRef;
    option: SpellCastOption;
    spend: boolean;
    concentrate: boolean;
    effect?: string;
  },
): { state: CharacterState; ended: Concentration | null } {
  const { option, spell, effect } = cast;
  if (effect !== undefined && !("source" in spell && ongoingEffectOf(spell, effect))) {
    throw new RangeError(`${effect} is no effect of this spell`);
  }
  const spent = cast.spend ? slotSpent(derived, state, option) : state;
  const concentrating = cast.concentrate
    ? concentrationStarted(spent, { spell, level: option.level })
    : { state: spent, ended: null };
  if (effect === undefined) return concentrating;
  return {
    ...concentrating,
    state: effectStarted(effectRemoved(concentrating.state, effect), effect, spell),
  };
}

/** The state with one slot of `option`, its pool's points or one of its feature's uses spent; a ritual or cantrip spends none. Throws a RangeError where too few are left. */
export function slotSpent(derived: Sheet, state: CharacterState, option: SpellCastOption) {
  if (option.via === "item") return itemSpent(state, option);
  if (option.via === "use") return useSpent(state, option);
  const spent = resourceSpent(derived, state, option);
  return option.use ? useSpent(spent, option) : spent;
}

function resourceSpent(derived: Sheet, state: CharacterState, option: SpellCastOption) {
  if (option.via === "ritual" || option.via === "cantrip") return state;
  const sheet = sheetState(derived, state);
  if (option.via === "pool") return poolSpent(sheet, option);
  const slot =
    option.via === "pact"
      ? sheet.pactSlots
      : sheet.spellSlots.find((held) => held.level === option.level);
  if (!slot || slot.expended >= slot.total) {
    throw new RangeError(`no ${option.via} slot of level ${option.level} left`);
  }
  const used = { ...slot, expended: slot.expended + 1 };
  if (option.via === "pact") return { ...state, pactSlots: used };
  const others = state.spellSlots.filter((held) => held.level !== used.level);
  return { ...state, spellSlots: [...others, used].sort((a, b) => a.level - b.level) };
}

function itemSpent(state: CharacterState, { item }: SpellCastOption): CharacterState {
  if (!item) throw new RangeError("no item to cast from");
  if (item.charges) {
    const { id } = item;
    if (!id) throw new RangeError(`${item.name} has no entry to spend charges from`);
    const spent = itemChargesSpent(state, id, item.charges.max) + item.charges.cost;
    if (spent > item.charges.max) throw new RangeError(`${item.name} has too few charges left`);
    const others = state.itemCharges.filter((counted) => counted.id !== id);
    return { ...state, itemCharges: [...others, { id, expended: spent }] };
  }
  if (!item.uses) return state;
  const spent = featureUsesSpent(state, item.uses.key, item.uses.count);
  if (spent >= item.uses.count) throw new RangeError(`${item.name} has no cast left`);
  return withFeatureUse(state, item.uses.key, spent + 1);
}

function useSpent(state: CharacterState, { use }: SpellCastOption) {
  if (!use) throw new RangeError("no use to cast from");
  const spent = featureUsesSpent(state, use.key, use.count);
  if (spent >= use.count) throw new RangeError("no use left to cast from");
  return withFeatureUse(state, use.key, spent + 1);
}

function poolSpent(sheet: CharacterState, { pool }: SpellCastOption) {
  const held =
    pool && sheet.classResources.find((each) => classResourceKey(each) === classResourceKey(pool));
  if (!pool || !held) throw new RangeError("no pool to cast from");
  if (held.maximum !== null && held.expended + pool.amount > held.maximum) {
    throw new RangeError(`${resourceLabel(pool.key)}: ${pool.amount} needed`);
  }
  return withClassResource(sheet, { ...held, expended: held.expended + pool.amount });
}

/** What a spell prints of its damage and healing: its dice, a cantrip's tiers by character level, and the dice each slot level above its own adds. */
type SpellDamageFacts = {
  level: number;
  damageDice?: string;
  damageTiers?: readonly { level: number; dice: string }[];
  damageUpcast?: string;
  healingDice?: string;
  healingUpcast?: string;
  tempHpDice?: string;
  tempHpUpcast?: string;
};

const POOL = /^(\d+)d(\d+)$/;

/** `dice` plus `step` once for each of `extra` slot levels, merged where both are one size of die. */
function upcast(dice: string | undefined, step: string | undefined, extra: number) {
  if (!dice || !step || extra <= 0) return dice;
  const base = POOL.exec(dice);
  const add = POOL.exec(step);
  if (base && add && base[2] === add[2]) {
    return `${Number(base[1]) + Number(add[1]) * extra}d${base[2]}`;
  }
  return dice + `+${step}`.repeat(extra);
}

/**
 * The notation a cast rolls for damage: a cantrip's tier at `characterLevel`, or the spell's
 * dice plus the upcast step once for each slot level `castLevel` is above the spell's. Undefined
 * where the spell prints no damage dice.
 */
export function spellDamageDice(
  spell: SpellDamageFacts,
  castLevel: number,
  characterLevel: number,
): string | undefined {
  if (spell.level === 0) {
    const tier = spell.damageTiers?.findLast((each) => each.level <= characterLevel);
    return tier?.dice ?? spell.damageDice;
  }
  return upcast(spell.damageDice, spell.damageUpcast, castLevel - spell.level);
}

/** The notation a cast rolls for the hit points it restores, as `spellDamageDice` does for damage. */
export function spellHealingDice(spell: SpellDamageFacts, castLevel: number): string | undefined {
  return upcast(spell.healingDice, spell.healingUpcast, castLevel - spell.level);
}

/** The notation a cast rolls for the temporary hit points it grants, or a flat amount such as "5+5" that starts with no die. */
export function spellTempHpDice(spell: SpellDamageFacts, castLevel: number): string | undefined {
  return upcast(spell.tempHpDice, spell.tempHpUpcast, castLevel - spell.level);
}

/** The total of a notation with no die, such as the "5+5" of a flat amount raised by a slot level; undefined where it holds one. */
export function flatAmount(notation: string): number | undefined {
  return /^\d+(\+\d+)*$/.test(notation)
    ? notation.split("+").reduce((sum, term) => sum + Number(term), 0)
    : undefined;
}

type SpellModifier = CharacterDerived["spellModifiers"][number];

/** What a held feature adds to one spell's roll: a flat `bonus`, `dice`, and the condition where the player takes it. */
export type SpellBonus = {
  source: string;
  bonus: number;
  dice: string | null;
  offer: string | null;
};

type SpellFacts = SpellDamageFacts & {
  name: string;
  school: string;
  origin?: { name: string; source: string };
  damageTypes?: readonly string[];
};

/** Whether `spell` cast at `castLevel` matches every term of `filter`. */
export function spellReaches(
  filter: SpellModifier["spells"],
  spell: Omit<SpellFacts, keyof SpellDamageFacts> & { level: number },
  castLevel: number,
) {
  return (
    (!filter.cantrip || spell.level === 0) &&
    (filter.minLevel === undefined || castLevel >= filter.minLevel) &&
    (filter.school === undefined || spell.school === filter.school) &&
    (filter.class === undefined || spell.origin?.name === filter.class) &&
    (filter.spell === undefined || spell.name === filter.spell) &&
    (!filter.types || filter.types.some((type) => spell.damageTypes?.includes(type)))
  );
}

/**
 * The bonuses held features add to the `on` roll of `spell` cast at `castLevel`, those that
 * always land and those the player may take. A spell without dice to roll takes none.
 */
export function spellBonuses(
  modifiers: readonly SpellModifier[],
  spell: SpellFacts,
  on: SpellModifier["on"],
  castLevel: number,
): SpellBonus[] {
  if ((on === "damage" ? spell.damageDice : spell.healingDice) === undefined) return [];
  return modifiers
    .filter(({ spells, on: kind }) => kind === on && spellReaches(spells, spell, castLevel))
    .map(({ source, bonus, plusSlotLevel, dice, offer }) => ({
      source,
      bonus: bonus + (plusSlotLevel ? castLevel : 0),
      dice,
      offer,
    }));
}

type SpellRollTerm = { source: string; value: number };

/**
 * `base` with the bonuses taken added, and the flat amount each adds as a term naming its
 * source, the notation a roll takes and the terms its record carries for its modifier.
 */
export function spellRoll(
  base: string,
  taken: readonly SpellBonus[],
  extra: readonly SpellRollTerm[] = [],
): { notation: string; terms: SpellRollTerm[] } {
  const terms = [...extra, ...taken.map(({ source, bonus }) => ({ source, value: bonus }))].filter(
    ({ value }) => value !== 0,
  );
  const flat = terms.reduce((sum, { value }) => sum + value, 0);
  const dice = taken.flatMap((each) => (each.dice ? [each.dice] : []));
  // Notation starts with a pool, so a flat base such as Heal's 70 follows any dice a bonus adds.
  const parts = flatAmount(base) === undefined ? [base, ...dice] : [...dice, base];
  return {
    notation: `${parts.join("+")}${flat === 0 ? "" : flat > 0 ? `+${flat}` : flat}`,
    terms,
  };
}

/** How many beams a cantrip makes at `characterLevel`, or undefined where it makes one. */
export function spellBeams(
  spell: { level: number; beamTiers?: readonly { level: number; count: number }[] },
  characterLevel: number,
): number | undefined {
  if (spell.level !== 0) return undefined;
  return spell.beamTiers?.findLast((each) => each.level <= characterLevel)?.count;
}

const ONCE = /\bto one\b[^,]*\bdamage roll\b/;

/**
 * The damage rolls a cast of `spell` makes from `base` with the bonuses `taken`: one for each
 * beam at `characterLevel`, numbered from 1, each taking every bonus but one offered "to one
 * damage roll", which the first beam alone takes. A spell that makes one beam rolls once, unnumbered.
 */
export function spellDamageRolls(
  spell: Parameters<typeof spellBeams>[0],
  base: string,
  taken: readonly SpellBonus[],
  characterLevel: number,
): { beam?: number; taken: readonly SpellBonus[]; notation: string; terms: SpellRollTerm[] }[] {
  const beams = spellBeams(spell, characterLevel);
  if (beams === undefined) return [{ taken, ...spellRoll(base, taken) }];
  const each = taken.filter(({ offer }) => offer === null || !ONCE.test(offer));
  return Array.from({ length: beams }, (_, index) => {
    const beamTaken = index === 0 ? taken : each;
    return { beam: index + 1, taken: beamTaken, ...spellRoll(base, beamTaken) };
  });
}
