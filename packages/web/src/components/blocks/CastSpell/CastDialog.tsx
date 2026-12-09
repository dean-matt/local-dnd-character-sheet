import { resourceLabel, type SpellCastOption } from "@dnd/character";
import { useId, useState } from "react";
import { levelLabel } from "../../../lib/spellLevel.ts";
import { Modal } from "../../Modal.tsx";
import { ModalEntry } from "../../ModalEntry.tsx";
import { CastAmount } from "./CastAmount.tsx";
import { CastConcentrate } from "./CastConcentrate.tsx";
import { CastEffects } from "./CastEffects.tsx";
import { CastRolls } from "./CastRolls.tsx";
import { useCastResult } from "./useCastResult.ts";

const PRIMARY =
  "min-h-11 rounded-control bg-accent px-3.5 font-semibold text-row text-white hover:bg-accent-hover aria-disabled:cursor-not-allowed aria-disabled:bg-subtle aria-disabled:text-muted";

const SECONDARY =
  "min-h-11 rounded-control px-3.5 font-semibold text-row hover:bg-subtle aria-disabled:cursor-not-allowed aria-disabled:text-muted";

type CastChoice = {
  option: SpellCastOption;
  spend: boolean;
  concentrate: boolean;
  roll: boolean;
  /** Whether the spell's healing or temporary hit points land on the character. */
  self: boolean;
  /** The ongoing effect to run on the character, or undefined where the spell is not cast on them. */
  effect: string | undefined;
  /** The index of the inventory entry to spend, or undefined to spend none. */
  spendEntry: number | undefined;
  /** The keys of the offered bonuses taken. */
  taken: string[];
  /** The dice total typed for the amount that lands on the character, where Display has rolling off. */
  typed: number | undefined;
};

const NO_ENTRY = "none";

const optionKey = (option: SpellCastOption) =>
  `${option.via}:${option.item?.entry ?? ""}:${option.level}${option.use && option.via !== "use" ? ":use" : ""}`;

const spendsResource = (option: SpellCastOption) =>
  option.via === "slot" ||
  option.via === "pact" ||
  option.via === "pool" ||
  option.via === "use" ||
  (option.via === "item" && (option.item?.charges || option.item?.uses) !== undefined);

const affordable = ({ left, pool, use, item }: SpellCastOption) =>
  (left === null || left >= (pool?.amount ?? item?.charges?.cost ?? 1)) &&
  (use === undefined || use.left >= 1);

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;

const spentLabel = ({ pool, use, via, item }: SpellCastOption) => {
  if (via === "item")
    return item?.charges ? `Spend ${plural(item.charges.cost, "charge")}` : "Spend the cast";
  if (pool) return `Spend the ${resourceLabel(pool.key).toLowerCase()}`;
  if (!use) return "Spend the slot";
  return via === "use" ? "Spend the use" : "Spend the slot and the use";
};

function optionLabel(option: SpellCastOption) {
  const base = slotLabel(option);
  return option.use && option.via !== "use"
    ? `${base}, spending a use (${option.use.left} left)`
    : base;
}

function itemLabel({ item, level, left }: SpellCastOption) {
  const dc = item?.dc === undefined ? "" : `, DC ${item.dc}`;
  const base = `${item?.name}, level ${level}${dc}`;
  if (item?.charges)
    return `${base}, ${plural(item.charges.cost, "charge")} (${left} of ${item.charges.max} left)`;
  if (item?.uses) return `${base}, ${left} of ${item.uses.count} casts left`;
  return `${base}, spending nothing`;
}

function slotLabel(option: SpellCastOption) {
  if (option.via === "item") return itemLabel(option);
  const left = option.left === 0 ? "none left" : `${option.left} left`;
  if (option.via === "use") return `Cast without a slot, ${left}`;
  if (option.pool) {
    const { amount, key } = option.pool;
    return `${resourceLabel(key)}, ${amount} to cast, ${option.left === null ? "unlimited" : left}`;
  }
  if (option.via === "pact") return `Pact slot, level ${option.level}, ${left}`;
  if (option.via === "ritual") return "As a ritual, spending no slot";
  return `Level ${option.level} slot, ${left}`;
}

/**
 * The choices a cast takes before it is applied: the slot level, pact slot or ritual cast it
 * goes by, refusing a slot or pool with too few left while the spend is on; whether it spends that slot;
 * and, for a spell that needs concentration, whether it concentrates, naming the held spell it
 * ends; and, for a spell that makes an attack or deals damage, whether to roll them. A cast
 * that consumes a costly component asks which inventory entry pays for it, or to cast
 * without one, before it can go. A spell that heals or grants temporary hit points asks
 * whether it lands on the character, which rolls it. A spell with an ongoing effect asks
 * whether it is cast on the character, and which effect where it has several. A cantrip offers no slot. The caller applies the choice and
 * closes the dialog once it lands.
 */
export function CastDialog({
  name,
  level,
  concentration,
  rolls,
  typedNotation,
  rollsLabel,
  selfEffect,
  effects,
  offers,
  options,
  held,
  consumed,
  inventory,
  busy,
  casting,
  error,
  onCast,
  onClose,
}: {
  name: string;
  level: number;
  concentration: boolean;
  /** Whether the spell has an attack or damage to roll. */
  rolls: boolean;
  /**
   * The dice a spell that lands on the character has the player type where rolling is off, at
   * the level cast and with the bonuses taken; undefined where it has none to type.
   */
  typedNotation: (level: number, taken: readonly string[]) => string | undefined;
  /** What the roll checkbox says. */
  rollsLabel: string;
  /** What the spell does to the character when it targets them, where the sheet applies it. */
  selfEffect: "heal" | "tempHp" | undefined;
  /** The ongoing effects the spell can have on the character, one to choose where it has several. */
  effects: readonly { name: string; choice?: string }[];
  /** The bonuses a feature offers for the roll, each taken where the player says its condition holds. */
  offers: readonly {
    key: string;
    source: string;
    bonus: number;
    dice: string | null;
    offer: string | null;
  }[];
  options: readonly SpellCastOption[];
  /** The spell concentration is held on, or undefined where none is. */
  held: string | undefined;
  /** The costly material component the cast uses up, where it uses one up. */
  consumed: { text: string; cost: string } | undefined;
  /** The entries a consumed component can be spent from, by their index in the inventory. */
  inventory: readonly { index: number; label: string }[];
  busy: boolean;
  /** A cast is still rolling: Cast waits, but the dialog can still be dismissed, cancelling it. */
  casting: boolean;
  error: string | undefined;
  onCast: (choice: CastChoice) => void;
  onClose: () => void;
}) {
  const id = useId();
  const [spend, setSpend] = useState(true);
  const [concentrate, setConcentrate] = useState(concentration);
  const [roll, setRoll] = useState(true);
  const [self, setSelf] = useState(false);
  const [applied, setApplied] = useState(false);
  const [effect, setEffect] = useState(effects[0]?.name ?? "");
  const [taken, setTaken] = useState<string[]>([]);
  const [paidBy, setPaidBy] = useState("");
  const usable = (option: SpellCastOption) =>
    !(spend && spendsResource(option) && !affordable(option));
  const [picked, setPicked] = useState(() => {
    const first = options.find(affordable);
    return first && optionKey(first);
  });
  const option = options.find((each) => optionKey(each) === picked);
  // An effect that ends with concentration needs the concentration that ends it.
  const concentrating = concentration && (concentrate || applied);
  const amount = useCastResult(self, option, taken, typedNotation);
  const ready =
    option !== undefined && usable(option) && !(consumed && paidBy === "") && !amount.waiting;
  const cantrip = level === 0;

  function cast() {
    if (busy || casting || !option || !ready) return;
    onCast({
      option,
      spend: spend && spendsResource(option),
      concentrate: concentrating,
      roll: rolls && (roll || self),
      self: self && selfEffect !== undefined,
      effect: applied && effect !== "" ? effect : undefined,
      taken,
      typed: amount.typed,
      spendEntry: consumed && paidBy !== NO_ENTRY ? Number(paidBy) : undefined,
    });
  }

  return (
    <Modal onClose={() => !busy && onClose()} size="narrow">
      <ModalEntry
        title={`Cast ${name}`}
        meta={cantrip ? "Cantrip" : levelLabel(level)}
        footer={
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-disabled={busy}
              onClick={() => !busy && onClose()}
              className={SECONDARY}
            >
              Cancel
            </button>
            <button
              type="button"
              aria-disabled={busy || casting || !ready}
              onClick={cast}
              className={PRIMARY}
            >
              Cast
            </button>
          </div>
        }
      >
        {cantrip ? (
          <p className="text-row">A cantrip spends no slot.</p>
        ) : options.length === 0 ? (
          <p role="alert" className="text-error text-row">
            No spell slot can cast {name}.
          </p>
        ) : (
          <fieldset className="flex flex-col gap-1">
            <legend className="mb-1 font-semibold text-label text-muted uppercase tracking-label">
              Cast with
            </legend>
            {options.map((each) => (
              <label key={optionKey(each)} className="flex items-center gap-2 text-row">
                <input
                  type="radio"
                  name={`${id}-option`}
                  checked={picked === optionKey(each)}
                  disabled={!usable(each)}
                  onChange={() => setPicked(optionKey(each))}
                />
                {optionLabel(each)}
              </label>
            ))}
          </fieldset>
        )}
        {options.some(spendsResource) && (
          <label className="flex items-center gap-2 text-row">
            <input type="checkbox" checked={spend} onChange={() => setSpend(!spend)} />
            {option ? spentLabel(option) : "Spend the slot"}
          </label>
        )}
        <CastConcentrate
          offered={concentration}
          checked={concentrating}
          locked={applied}
          onChange={() => setConcentrate(!concentrate)}
        />
        <CastRolls
          rolls={rolls}
          rollsLabel={rollsLabel}
          selfEffect={selfEffect}
          offers={offers}
          roll={roll}
          self={self}
          taken={taken}
          onRoll={setRoll}
          onSelf={setSelf}
          onTaken={setTaken}
        />
        <CastAmount selfEffect={selfEffect} amount={amount} />
        <CastEffects
          effects={effects}
          applied={applied}
          effect={effect}
          onApplied={setApplied}
          onEffect={setEffect}
        />
        {concentrating && held && (
          <p className="text-muted text-row">Ends concentration on {held}.</p>
        )}
        {consumed && (
          <>
            <p className="text-row">
              Consumes {consumed.text} ({consumed.cost}).
            </p>
            <label className="flex flex-col gap-1 text-row">
              Spend from the inventory
              <select
                value={paidBy}
                onChange={(event) => setPaidBy(event.target.value)}
                className="min-h-11 rounded-control border border-border bg-surface px-2"
              >
                <option value="" disabled>
                  Choose…
                </option>
                <option value={NO_ENTRY}>Cast without spending one</option>
                {inventory.map(({ index, label }) => (
                  <option key={index} value={index}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        {error && (
          <p role="alert" className="text-error text-row">
            {name} was not cast: {error}
          </p>
        )}
      </ModalEntry>
    </Modal>
  );
}
