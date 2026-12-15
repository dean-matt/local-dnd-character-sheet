import { alignmentName } from "@dnd/catalog";
import {
  type Ability,
  type CharacterDerived,
  type CharacterRecord,
  type CharacterState,
  derivedValue,
  displayName,
  effectEnded,
  effectRunning,
  effectStarted,
  featureDamageDice,
  featuresUsed,
  houseRule,
  itemKey,
  offerSlots,
  type SpellCastOption,
  type SpentAmmunition,
  slotSpent,
  spellCastOptions,
  spentAmmunitionOf,
  usedThisTurn,
  VEX,
  withAmmunitionSpent,
  withGearMerged,
} from "@dnd/character";
import { type ComponentProps, type ReactNode, useContext, useState } from "react";
import { useAnnouncedStateWrite } from "../../hooks/useAnnouncedStateWrite.ts";
import { useCharacterInventory } from "../../hooks/useCharacterInventory.ts";
import { useCharacterSpells } from "../../hooks/useCharacterSpells.ts";
import { useCharacterState } from "../../hooks/useCharacterState.ts";
import { useConditionEffects } from "../../hooks/useConditionEffects.ts";
import { useHeldForm } from "../../hooks/useHeldForm.ts";
import { useHomebrewNames } from "../../hooks/useHomebrewNames.ts";
import type { StateWrite } from "../../hooks/useReplaceCharacterState.ts";
import { useReplaceDefinitionAndState } from "../../hooks/useReplaceDefinitionAndState.ts";
import { useRollingFor } from "../../hooks/useRollingFor.ts";
import { editInventoryEntry } from "../../lib/editInventoryEntry.ts";
import { rollTerms } from "../../lib/rollTerms.ts";
import { OptionRow } from "../OptionRow.tsx";
import { RollBonusButton } from "../RollBonusButton.tsx";
import { RulesText } from "../RulesText/RulesText.tsx";
import { RollingFor } from "../rollerContext.ts";
import { AttackAfterRoll } from "./AttackAfterRoll.tsx";
import { AttackRoll } from "./AttackRoll.tsx";
import { AttackTrades } from "./AttackTrades.tsx";
import { attackRollEffects, dealt, type Landed, tradeKey } from "./attack.ts";
import { DamageFace } from "./DamageFace.tsx";
import { FeatureDamage } from "./FeatureDamage.tsx";
import { OverrideMarks } from "./OverrideMarks.tsx";
import { signed } from "./signed.ts";

type Attack = CharacterDerived["attacks"][number];

/** The features a damage roll names: the one that cheats its low dice, and the one that adds dice only on a critical hit. */
const withDamageDice = <T extends { source: string }>(
  sources: T[],
  { lowDice, criticalDice }: Pick<NonNullable<Attack["damage"]>, "lowDice" | "criticalDice">,
  critical: boolean,
) => [
  ...sources,
  ...(lowDice ? [lowDice] : []),
  ...(critical && criticalDice ? [criticalDice] : []),
];

/** " with" each source, for a roll's label. */
const withSources = (entries: readonly { source: string }[]) =>
  entries.map(({ source }) => ` with ${source}`).join("");

/** Beside the damage only where an item lowers the number a critical hit needs, so the usual 20 adds nothing. */
function critRange({ critThreshold }: Pick<Attack, "critThreshold">) {
  const lowest = derivedValue(critThreshold);
  return lowest < 20 && <span className="text-label text-muted">Crit {lowest}–20</span>;
}

/** Each type a row's damage deals: the weapon's, the item damage `struck`, and the feature damage that lands. */
function damageTypes(
  { damage, featureDamage }: Pick<Attack, "damage" | "featureDamage">,
  struck: NonNullable<Attack["extraDamage"]>,
  taken: Attack["featureDamage"],
) {
  const types = new Set([damage?.type, ...struck.map(({ type }) => type)]);
  for (const entry of featureDamage)
    if (!entry.offer || taken.includes(entry)) types.add(entry.type ?? undefined);
  return [...types].filter((type): type is string => !!type);
}

/** The table's flanking rule for a weapon that states no range, which the sheet takes for melee; a thrown weapon states one and is offered none. */
export function meleeFlanking(attack: Attack, definition: CharacterRecord["definition"]) {
  return attack.ammunition || attack.range ? undefined : houseRule(definition, "flanking");
}

/** The stack an attack spends from: the one picked while it is still a stack, else the first. */
function spendFrom(attack: Attack, picked: number | undefined) {
  const stacks = attack.ammunition?.stacks ?? [];
  return stacks.find(({ entry }) => entry === picked) ?? stacks[0];
}

export const leftIn = ({ ammunition }: Attack) =>
  ammunition?.stacks.reduce((total, { quantity }) => total + quantity, 0) ?? 0;

/** Range, the ammunition fired with a count of what is left, and a firearm's reload. */
export function weaponNotes(
  attack: Attack,
  ammo: {
    name: (entry: number) => string;
    picked: number | undefined;
    pick: (entry: number) => void;
    recover: (() => void) | undefined;
  },
  refused: string | undefined,
) {
  const { range, ammunition, reload } = attack;
  const from = spendFrom(attack, ammo.picked);
  return (
    <>
      {range && (
        <p className="text-label text-muted">
          Range {range.normal}/{range.long} ft
        </p>
      )}
      {ammunition && (
        <p className="text-label text-muted">
          Ammunition: <RulesText text={`{@item ${ammunition.type}}`} /> ({leftIn(attack)} left)
        </p>
      )}
      {ammunition && ammunition.stacks.length > 1 && from && (
        <label className="flex items-center gap-1 text-label text-muted">
          Spend from
          <select
            value={from.entry}
            onChange={(event) => ammo.pick(Number(event.target.value))}
            className="min-h-6 min-w-0 rounded-control border border-border bg-surface"
          >
            {ammunition.stacks.map(({ entry, quantity }) => (
              <option key={entry} value={entry}>
                {ammo.name(entry)} ({quantity})
              </option>
            ))}
          </select>
        </label>
      )}
      {ammo.recover && (
        <button
          type="button"
          onClick={ammo.recover}
          className="min-h-6 self-start rounded-control border border-border bg-surface px-1 text-label"
        >
          Recover one piece
        </button>
      )}
      {refused && (
        <p role="alert" className="text-error text-label">
          {refused}
        </p>
      )}
      {reload && <p className="text-label text-muted">Reload {reload}</p>}
    </>
  );
}

const addUp = (taken: Attack["options"], part: "attack" | "damage", from: number) =>
  taken.reduce((sum, option) => sum + option[part], from);

/** The dice that roll with the d20 for the trades taken. */
const ridersOf = (taken: Attack["options"]) =>
  taken.flatMap(({ source, dice }) => (dice ? [{ source, dice }] : []));

/** The attack roll's bonus and logged terms with each trade taken added as its own term. */
function tradedAttack(field: Attack["attackBonus"], taken: Attack["options"]) {
  const terms = rollTerms(field);
  return {
    bonus: addUp(taken, "attack", derivedValue(field)),
    terms: terms && [
      ...terms,
      ...taken.flatMap(({ source, attack }) => (attack === 0 ? [] : [{ source, value: attack }])),
    ],
  };
}

/** The target's alignment, asked where an item deals extra damage by it, each option naming that damage. */
function alignmentPicker(
  extras: NonNullable<Attack["extraDamage"]>,
  alignments: readonly string[],
  chosen: string,
  pick: (code: string) => void,
) {
  return (
    <label className="flex items-center gap-1 text-label">
      Target alignment
      <select
        value={chosen}
        onChange={(event) => pick(event.target.value)}
        className="min-h-6 min-w-0 rounded-control border border-border bg-surface"
      >
        <option value="">Other</option>
        {alignments.map((code) => (
          <option key={code} value={code}>
            {alignmentName(code)} (
            {extras
              .filter(({ targetAlignment }) => targetAlignment === code)
              .map(({ dice, type }) => `+${dice} ${type}`)
              .join(", ")}
            )
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * The writes that take a waiting Vex, absent while none waits, and that mark a hit with Vex. Each
 * calls `fresh` first, since a new or a taken Vex leaves no row's choice standing.
 */
function vexWrites(
  state: CharacterState | undefined,
  write: (after: StateWrite, text: string) => Promise<boolean>,
  fresh: () => void,
) {
  return {
    take:
      state && effectRunning(state, VEX)
        ? () => {
            fresh();
            void write((latest) => effectEnded(latest, VEX), "Vex taken");
          }
        : undefined,
    mark: () => {
      fresh();
      void write(
        (latest) => effectStarted(effectEnded(latest, VEX), VEX),
        "Vex: advantage on the next attack against that creature",
      );
    },
  };
}

type SlotPick = { slot?: SpellCastOption; versus: boolean };
const NO_SMITE: SlotPick = { versus: false };

/**
 * The state after paying for the damage features taken on a row: the slot each smite takes and
 * the once-a-turn uses, with words for what was spent; or why it could not be paid.
 */
function featureSpend(
  derived: CharacterDerived,
  latest: CharacterState,
  taken: Attack["featureDamage"],
  pickFor: (entry: Attack["featureDamage"][number]) => SlotPick,
): { after: CharacterState; text: string } | { refused: string } {
  const once = taken.filter(({ offer }) => offer?.oncePerTurn).map(({ source }) => source);
  const slotWords: string[] = [];
  let after = featuresUsed(latest, once);
  for (const entry of taken.filter(({ offer }) => offer?.slot)) {
    const { slot } = pickFor(entry);
    if (!slot) continue;
    try {
      after = slotSpent(derived, after, slot);
      slotWords.push(`a level ${slot.level} slot on ${entry.source}`);
    } catch (error) {
      return { refused: `${entry.source} was not used: ${(error as Error).message}` };
    }
  }
  const words = [...slotWords, ...once.map((source) => `${source} this turn`)];
  return { after, text: `Used ${words.join(" and ")}` };
}

/** The slot the player picked while it is still left, else the lowest left. */
const pickedSlot = (slots: readonly SpellCastOption[], picked: SpellCastOption | undefined) =>
  slots.find((option) => option.via === picked?.via && option.level === picked.level) ?? slots[0];

/**
 * What a row's feature damage adds to its damage roll: the offers taken and not used up this
 * turn, nor wanting a slot where none is left, and the dice and flat bonus of those and of
 * what always lands, with each one's dice as a part for the damage breakdown.
 */
function rowFeatureDamage(
  features: Attack["featureDamage"],
  chosen: readonly string[],
  used: (entry: Attack["featureDamage"][number]) => boolean,
  pickFor: (entry: Attack["featureDamage"][number]) => SlotPick,
) {
  const taken = features.filter(
    (entry) =>
      entry.offer &&
      !used(entry) &&
      (!entry.offer.slot || pickFor(entry).slot) &&
      chosen.includes(entry.source),
  );
  const landing = [...features.filter((entry) => !entry.offer), ...taken];
  const parts = landing.flatMap((entry) => {
    const { slot, versus } = pickFor(entry);
    const dice = featureDamageDice(entry, slot?.level, versus);
    return dice ? [{ source: entry.source, dice, type: entry.type }] : [];
  });
  return {
    taken,
    parts,
    dice: parts.map(({ dice }) => `+${dice}`).join(""),
    bonus: landing.reduce((sum, { bonus }) => sum + bonus, 0),
  };
}

/**
 * A row's damage roll: the weapon's dice, held by `grip`, with the item damage `struck` and the
 * feature damage `added`, each as a part for the damage breakdown, and the modifier the trades
 * `taken` raise.
 */
function rolledDamage(
  damage: NonNullable<Attack["damage"]>,
  grip: Attack["grip"] | undefined,
  struck: NonNullable<Attack["extraDamage"]>,
  added: ReturnType<typeof rowFeatureDamage>,
  taken: Attack["options"],
) {
  return {
    ...damage,
    parts: [
      { source: grip ? `Weapon, ${grip.held}` : "Weapon", dice: damage.dice, type: damage.type },
      ...struck,
      ...added.parts,
    ].map(({ source, dice, type }) => ({ label: source, value: dealt(dice, type) })),
    dice: `${damage.dice}${struck.map(({ dice }) => `+${dice}`).join("")}${added.dice}`,
    bonus: addUp(taken, "damage", derivedValue(damage.modifier)) + added.bonus,
  };
}

/**
 * The state and controls of the weapon-shaped strikes on `character`'s sheet: a waiting Vex,
 * the trades and feature damage each row takes, its critical-hit flag, and the ammunition and
 * once-a-turn uses its rolls spend. `strike` gives one row's parts, which the Attacks card and an
 * inventory row each lay out.
 */
export function useStrikes(character: CharacterRecord, derived: CharacterDerived) {
  const names = useHomebrewNames();
  const open = useContext(RollingFor) !== null;
  const rolling = useRollingFor() !== null;
  const inventory = useCharacterInventory(character.id);
  const spells = useCharacterSpells(character.id);
  const { definition } = character;
  const replace = useAnnouncedStateWrite(character.id);
  const both = useReplaceDefinitionAndState(character.id);
  const [picked, setPicked] = useState<Record<number, number>>({});
  const play = useCharacterState(character.id);
  const [target, setTarget] = useState<Record<string, string>>({});
  const [crit, setCrit] = useState<Record<string, boolean>>({});
  const setCritical = (key: string, on: boolean) => setCrit((now) => ({ ...now, [key]: on }));
  const [traded, setTraded] = useState<Record<string, readonly string[]>>({});
  const [refused, setRefused] = useState<Record<number, { message: string; left: number }>>({});
  const [landed, setLanded] = useState<Record<string, Landed | undefined>>({});
  const [adding, setAdding] = useState<Record<string, readonly string[]>>({});
  const [smite, setSmite] = useState<Record<string, Record<string, SlotPick>>>({});
  const slots: SpellCastOption[] = play.data
    ? spellCastOptions({ level: 1, ritual: false }, derived, play.data.state).filter(
        ({ left }) => left !== null && left > 0,
      )
    : [];
  const used = (feature: string) =>
    play.data !== undefined && usedThisTurn(play.data.state, feature);
  const usedNow = (entry: Attack["featureDamage"][number]) =>
    entry.offer?.oncePerTurn === true && used(entry.source);
  const [unvexed, setUnvexed] = useState<Record<string, boolean>>({});
  const vexes = vexWrites(play.data?.state, replace.write, () => setUnvexed({}));
  const markVex = rolling ? vexes.mark : undefined;
  /** What a row's attack roll applies of a waiting Vex: absent where none waits or the player unticked it. */
  const vexOf = (rowKey: string) => (unvexed[rowKey] ? undefined : vexes.take);
  /**
   * The toggle that applies a waiting Vex to a row's attack roll, on to start, since the
   * sheet cannot tell which creature the attack aims at.
   */
  const vexBox = (rowKey: string) =>
    rolling &&
    vexes.take && (
      <OptionRow
        pressed={!unvexed[rowKey]}
        onToggle={(on) => setUnvexed((now) => ({ ...now, [rowKey]: !on }))}
        name={VEX}
      />
    );
  const heldEffects = useConditionEffects(character.id, definition, "attack");
  const held = useHeldForm(character.id);
  const attackEffects = (ability: Ability) => attackRollEffects(derived, heldEffects, ability);
  const unarmed = derived.unarmedStrike;
  const offHand = derived.offHandAttack;
  // A held form lists the merged weapons in its locked group; a Wild Shape holds none and drops them.
  const wielded =
    play.data && !held
      ? withGearMerged(definition.inventory, play.data.state)
      : definition.inventory;
  const weapons = derived.attacks.filter((attack) => wielded[attack.entry]?.equipped);
  const nameOf = (entry: number): string => {
    const ref = definition.inventory[entry]?.ref;
    return inventory.data?.items[entry]?.name ?? (ref ? displayName(ref, names) : "Weapon");
  };

  /** Spends one piece before the attack roll; false, with the reason shown, where none is spent. */
  async function spend(attack: Attack, name: string) {
    const refuse = (message: string) => {
      setRefused((now) => ({ ...now, [attack.entry]: { message, left: leftIn(attack) } }));
      return false;
    };
    const from = spendFrom(attack, picked[attack.entry]);
    const drawn = from && definition.inventory[from.entry];
    const ammunition = attack.ammunition;
    if (!from || !drawn || !ammunition) return refuse(`${name} has no ammunition left to fire.`);
    if (replace.writing) return false;
    setRefused(({ [attack.entry]: _gone, ...rest }) => rest);
    try {
      await both.mutateAsync({
        state: (latest) =>
          withAmmunitionSpent(
            latest,
            { type: ammunition.type, ref: drawn.ref, variant: drawn.variant },
            1,
          ),
        edit: (latest) =>
          editInventoryEntry(latest, from.entry, drawn, (entry) =>
            entry.quantity > 1 ? { ...entry, quantity: entry.quantity - 1 } : null,
          ),
      });
    } catch (error) {
      return refuse(`${name} was not fired: ${(error as Error).message}`);
    }
    if (from.quantity === 1) setPicked(({ [attack.entry]: _gone, ...rest }) => rest);
    replace.announce(`Spent one ${nameOf(from.entry)}, ${leftIn(attack) - 1} left`);
    return true;
  }

  /** Returns one piece to the stack holding that item, or adds a loose one where the last was spent. */
  async function recover(attack: Attack, piece: SpentAmmunition, stack: number | undefined) {
    if (replace.writing) return;
    const drawn = stack === undefined ? undefined : definition.inventory[stack];
    try {
      await both.mutateAsync({
        state: (latest) => withAmmunitionSpent(latest, piece, -1),
        edit: (latest) => {
          if (stack !== undefined && drawn) {
            return editInventoryEntry(latest, stack, drawn, (entry) => ({
              ...entry,
              quantity: entry.quantity + 1,
            }));
          }
          // The record keeps only the item, so a loose piece carries no override, id or container.
          const { ref, variant } = piece;
          return {
            ...latest,
            inventory: [
              ...latest.inventory,
              { ref, variant, quantity: 1, carried: true, equipped: false, attuned: false },
            ],
          };
        },
      });
    } catch (error) {
      replace.announce(`Nothing recovered: ${(error as Error).message}`);
      return;
    }
    replace.announce(`Recovered one ${displayName(piece.ref, names)}, ${leftIn(attack) + 1} left`);
  }

  function recoverer(attack: Attack) {
    if (!attack.ammunition || !play.data) return undefined;
    const piece = spentAmmunitionOf(play.data.state, attack.ammunition.type);
    if (!piece) return undefined;
    const held = attack.ammunition.stacks.find((stack) => {
      const entry = definition.inventory[stack.entry];
      return entry && itemKey(entry) === itemKey(piece);
    });
    return () => recover(attack, piece, held?.entry);
  }

  /**
   * What the row's feature damage adds to its roll, the slot each smite on it would spend, and
   * the spend to run before the roll where what is taken costs a slot or a turn's use.
   */
  function rowDamage(rowKey: string, features: Attack["featureDamage"]) {
    const chosen = adding[rowKey] ?? [];
    const pickFor = ({ source, offer }: Attack["featureDamage"][number]): SlotPick => {
      const own = smite[rowKey]?.[source] ?? NO_SMITE;
      return { ...own, slot: pickedSlot(offerSlots(slots, offer), own.slot) };
    };
    const added = rowFeatureDamage(features, chosen, usedNow, pickFor);
    const spends = added.taken.some(({ offer }) => offer?.slot || offer?.oncePerTurn);
    return {
      pickFor,
      added,
      spend: spends ? () => spendFeatures(added.taken, pickFor) : undefined,
    };
  }

  /** Clears the trades and feature damage taken on a row, once its damage is logged. */
  function clearTaken(rowKey: string) {
    setTraded((now) => ({ ...now, [rowKey]: [] }));
    setAdding((now) => ({ ...now, [rowKey]: [] }));
    setLanded((now) => ({ ...now, [rowKey]: undefined }));
  }

  /** The feature damage controls of one row, the slot each smite would spend among them. */
  function featureCell(
    rowKey: string,
    { damage, featureDamage }: Pick<Attack, "damage" | "featureDamage">,
    pickFor: (entry: Attack["featureDamage"][number]) => SlotPick,
  ) {
    const pick = (source: string, change: Partial<SlotPick>) =>
      setSmite((now) => ({
        ...now,
        [rowKey]: {
          ...now[rowKey],
          [source]: { ...(now[rowKey]?.[source] ?? NO_SMITE), ...change },
        },
      }));
    return (
      <FeatureDamage
        entries={damage ? featureDamage : []}
        rolling={rolling}
        taken={adding[rowKey] ?? []}
        take={(source, on) =>
          setAdding((now) => {
            const rest = (now[rowKey] ?? []).filter((name) => name !== source);
            return { ...now, [rowKey]: on ? [...rest, source] : rest };
          })
        }
        used={usedNow}
        slots={slots}
        pickFor={pickFor}
        pickSlot={(source, slot) => pick(source, { slot })}
        setVersus={(source, on) => pick(source, { versus: on })}
      />
    );
  }

  /** Records a once-a-turn weapon mastery used before its roll; false, with the reason spoken, where it is used already. */
  async function spendOnce(feature: string) {
    const latest = play.data?.state;
    if (!latest) return false;
    if (usedThisTurn(latest, feature)) {
      replace.announce(`${feature} is already used this turn`);
      return false;
    }
    const after = featuresUsed(latest, [feature]);
    return after === latest || replace.write(after, `Used ${feature} this turn`);
  }

  /** Writes what the damage features taken on a row cost; false, with the reason spoken, where it could not. */
  async function spendFeatures(
    taken: Attack["featureDamage"],
    pickFor: (entry: Attack["featureDamage"][number]) => SlotPick,
  ) {
    const latest = play.data?.state;
    if (!latest) return false;
    const spend = featureSpend(derived, latest, taken, pickFor);
    if ("refused" in spend) {
      replace.announce(spend.refused);
      return false;
    }
    return spend.after === latest || replace.write(spend.after, spend.text);
  }

  /**
   * One weapon-shaped row: the bonus, the attack and damage rolls, and the critical-hit flag
   * and the feature trades the two share. A trade taken stays taken until a damage roll is
   * logged, so a miss carries it to the next attack; so does feature damage taken. `overrideKey`
   * is the derived field the row's numbers override, absent where they override none.
   */
  function strike({
    key,
    name,
    rowKey,
    overrideKey,
    ability,
    attack,
    flanking,
    beforeRoll,
    notes,
    untyped,
  }: {
    key: string | number;
    name: string;
    rowKey: string;
    overrideKey: string | undefined;
    ability: Ability;
    attack: Pick<
      Attack,
      "attackBonus" | "critThreshold" | "damage" | "extraDamage" | "featureDamage" | "options"
    > & { grip?: Attack["grip"] };
    flanking: ComponentProps<typeof AttackRoll>["flanking"];
    beforeRoll?: () => Promise<boolean>;
    notes?: ReactNode;
    /** Leaves the damage types off the damage button, for a row that shows them elsewhere. */
    untyped?: boolean | undefined;
  }) {
    const { damage } = attack;
    const extras = attack.extraDamage ?? [];
    const struck = extras.filter(({ targetAlignment }) => targetAlignment === target[rowKey]);
    const alignments = [...new Set(extras.map(({ targetAlignment }) => targetAlignment))];
    const chosen = alignments.includes(target[rowKey] ?? "") ? (target[rowKey] ?? "") : "";
    const options = attack.options.filter(({ afterRoll }) => !afterRoll);
    const afterRoll = attack.options.filter((option) => option.afterRoll);
    const taken = options.filter((option) => traded[rowKey]?.includes(tradeKey(option)));
    const critical = crit[rowKey] ?? false;
    const take = (trade: Attack["options"][number], on: boolean) =>
      setTraded((now) => {
        const sameSource = new Set(
          options.filter(({ source }) => source === trade.source).map(tradeKey),
        );
        const rest = (now[rowKey] ?? []).filter((other) => !sameSource.has(other));
        return { ...now, [rowKey]: on ? [...rest, tradeKey(trade)] : rest };
      });
    const { pickFor, added, spend } = rowDamage(rowKey, attack.featureDamage);
    const rolled = damage && rolledDamage(damage, attack.grip, struck, added, taken);
    return {
      key,
      name,
      notes,
      attackTaken: taken.length,
      damageTaken: added.taken.length + (critical ? 1 : 0),
      breakdown: {
        attack,
        overrideKey,
        effects: attackEffects(ability),
        dice: rolled && { total: rolled.dice, parts: rolled.parts },
      },
      attackRoll: (
        <AttackRoll
          label={`${name} attack`}
          type="attack"
          origin={name}
          {...tradedAttack(attack.attackBonus, taken)}
          effects={attackEffects(ability)}
          beforeRoll={beforeRoll}
          critAt={Math.min(
            derivedValue(attack.critThreshold),
            ...taken.map(({ critical }) => critical ?? 20),
          )}
          flanking={flanking}
          riders={ridersOf(taken)}
          vex={vexOf(rowKey)}
          onRolled={(hit, logged, rolled) => {
            setCritical(rowKey, hit);
            if (!logged) return;
            const spent = new Set(
              taken.filter(({ dice, oncePerTurn }) => dice && oncePerTurn).map(tradeKey),
            );
            setTraded((now) => ({
              ...now,
              [rowKey]: (now[rowKey] ?? []).filter((each) => !spent.has(each)),
            }));
            setLanded((now) => ({
              ...now,
              [rowKey]: { label: `${name} attack`, roll: rolled, sources: [] },
            }));
          }}
        />
      ),
      damageRoll: rolled && (
        <RollBonusButton
          label={`${name} damage${struck.map(({ dice, type }) => ` and ${dice} ${type}`).join("")}${withSources(
            withDamageDice([...taken, ...added.taken], rolled, critical),
          )}`}
          type="damage"
          origin={name}
          dice={rolled.dice}
          bonus={rolled.bonus}
          critical={critical}
          lowDice={rolled.lowDice}
          criticalDice={rolled.criticalDice?.dice}
          beforeRoll={spend}
          face={
            <DamageFace
              dice={rolled.dice}
              bonus={rolled.bonus}
              deals={damageTypes(attack, struck, added.taken).join(" + ")}
              untyped={untyped}
              critical={critical}
            />
          }
          onRolled={(_hit, logged) => {
            setCritical(rowKey, false);
            if (logged) clearTaken(rowKey);
          }}
        />
      ),
      afterDamage: (
        <>
          <OverrideMarks
            fields={[
              { what: "attack bonus", value: attack.attackBonus, format: signed },
              { what: "damage modifier", value: damage?.modifier, format: signed },
              { what: "critical hit on", value: attack.critThreshold, format: String },
            ]}
          />
          {critRange(attack)}
          {damage && rolling && (
            <AttackAfterRoll
              characterId={character.id}
              origin={name}
              options={afterRoll}
              landed={landed[rowKey]}
              applied={(next) => setLanded((now) => ({ ...now, [rowKey]: next }))}
            />
          )}
          {damage &&
            rolling &&
            alignments.length > 0 &&
            alignmentPicker(extras, alignments, chosen, (code) =>
              setTarget((now) => ({ ...now, [rowKey]: code })),
            )}
        </>
      ),
      attackOptions: (
        <>
          {vexBox(rowKey)}
          {damage && <AttackTrades options={options} taken={taken} take={take} />}
        </>
      ),
      damageOptions: damage && (
        <>
          <OptionRow
            pressed={critical}
            onToggle={(on) => setCritical(rowKey, on)}
            name="Critical hit"
          />
          {featureCell(rowKey, attack, pickFor)}
        </>
      ),
    };
  }

  return {
    names,
    open,
    rolling,
    spells,
    definition,
    replace,
    crit,
    setCritical,
    used,
    vexOf,
    vexBox,
    markVex,
    heldEffects,
    held,
    attackEffects,
    unarmed,
    offHand,
    weapons,
    nameOf,
    picked,
    setPicked,
    refused,
    spend,
    spendOnce,
    recoverer,
    strike,
  };
}

export type StrikeParts = ReturnType<ReturnType<typeof useStrikes>["strike"]>;
